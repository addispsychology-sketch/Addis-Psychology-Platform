import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import {testLiveCallBalances} from './live-call-db.mjs';
import {testAndroidPush} from './mobile-db.mjs';

test('migration enforces participant access, sender identity, and approval privileges', async () => {
  const db = new PGlite();
  try {
    // Supabase-owned schemas/functions are represented locally; policy SQL is unchanged.
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create schema realtime;
      create schema storage;
      create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, metadata jsonb);
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated;
      grant select, insert, update, delete on storage.objects to authenticated;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create table realtime.messages(id bigint, extension text);
      alter table realtime.messages enable row level security;
      create function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic', true) $$;
      create function realtime.send(payload jsonb,event text,topic text,private boolean default true) returns void language sql as $$ select $$;
      grant usage on schema public, auth, realtime to anon, authenticated, service_role;
      grant select, insert on realtime.messages to authenticated;
      create publication supabase_realtime;
    `);
    await db.exec(readFileSync(new URL('./cron-fixture.sql', import.meta.url), 'utf8'));
    const migrations = new URL('../supabase/migrations/', import.meta.url);
    for (const file of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
      // pg_cron and pg_net are hosted scheduler APIs; exercise application SQL unchanged.
      const sql=readFileSync(new URL(file,migrations),'utf8').replace(/^create extension if not exists pg_(cron|net).*;$/gm,'');
      await db.exec(sql);
    }
    await testLiveCallBalances(db);
    await testAndroidPush(db);
    assert.equal((await db.query("select schedule from cron.job where jobname = 'addis-notification-delivery'")).rows[0].schedule, '*/5 * * * *');
    assert.equal((await db.query("select count(*)::int as count from cron.job_run_details where end_time < now() - interval '1 day'")).rows[0].count, 0);
    assert.equal((await db.query("select count(*)::int as count from cron.job_run_details")).rows[0].count, 1);
    assert.equal((await db.query("select has_function_privilege('authenticated', 'public.claim_phone_login(text,integer)', 'execute') as allowed")).rows[0].allowed, false);
    await db.exec('set role service_role');
    for (let attempt = 1; attempt <= 10; attempt++) {
      const limited = await db.query("select public.claim_phone_login(repeat('a',64),8) as allowed");
      assert.equal(limited.rows[0].allowed, attempt <= 8);
    }
    await db.exec("update public.auth_attempt_windows set started_at = now() - interval '16 minutes'");
    assert.equal((await db.query("select public.claim_phone_login(repeat('a',64),8) as allowed")).rows[0].allowed, true);
    await db.exec('reset role');
    const applicant = '00000000-0000-4000-8000-000000000099';
    await db.exec('begin');
    await db.query('insert into auth.users(id) values ($1)', [applicant]);
    await db.exec('set local role service_role');
    const submitApplication = () => db.query(
      `select public.submit_practice_application(
        $1, '', '', '{"name":"Test practitioner"}'::jsonb, '{}'::jsonb,
        '{"cv":{"name":"CV.pdf"}}'::jsonb, '2026-12-13', 'Optional reference', true, false
      ) as id`,
      [applicant],
    );
    const firstSubmission = await submitApplication();
    assert.deepEqual((await submitApplication()).rows, firstSubmission.rows);
    const confirmation = await db.query('select kind, channel from public.notification_jobs where recipient=$1', [applicant]);
    assert.deepEqual(confirmation.rows, [{kind:'application', channel:'telegram'}]);
    const application = await db.query(
      'select email, phone, license, appointment_fee_percent from public.practice_applications where user_id=$1',
      [applicant],
    );
    assert.deepEqual(application.rows, [{email:'', phone:'', license:'Optional reference', appointment_fee_percent:50}]);
    await db.exec('rollback');
    const privileges = await db.query("select has_function_privilege('anon', 'private.is_participant(uuid)', 'execute') as anonymous_access");
    assert.equal(privileges.rows[0].anonymous_access, false);
    assert.equal((await db.query("select has_table_privilege('authenticated','public.telegram_support_chats','select') as allowed")).rows[0].allowed,false);
    assert.equal((await db.query("select has_function_privilege('authenticated','public.link_telegram_support_payment(text,text,text,text,text,uuid)','execute') as allowed")).rows[0].allowed,false);
    assert.equal((await db.query("select has_table_privilege('authenticated','public.telegram_support_receipts','select') as allowed")).rows[0].allowed,false);
    await db.exec('begin');
    const receiptClient='00000000-0000-4000-8000-000000000301', receiptPayment='00000000-0000-4000-8000-000000000302';
    await db.query('insert into auth.users(id) values ($1)',[receiptClient]);
    await db.query('insert into public.telegram_accounts(user_id,telegram_id) values ($1,123456789)',[receiptClient]);
    await db.exec("insert into public.telegram_support_receipts(reference,telegram_id,proof_path,mime_type) values (repeat('a',24),123456789,'private-test-receipt','application/pdf')");
    await db.exec('set local role service_role');
    const linkReceipt=()=>db.query('select public.link_telegram_support_payment(repeat(\'a\',24),\'text\',\'cbe\',$1,repeat(\'f\',64),$2) as id',[receiptClient+'/'+receiptPayment,receiptPayment]);
    assert.equal((await linkReceipt()).rows[0].id,receiptPayment);
    assert.equal((await linkReceipt()).rows[0].id,receiptPayment,'a retry must return the original payment');
    assert.equal((await db.query('select count(*)::int n from public.credit_lots where payment_id=$1',[receiptPayment])).rows[0].n,1,'receipt retries must not duplicate credits');
    assert.deepEqual((await db.query('select texts,voice_seconds from public.credit_lots where payment_id=$1',[receiptPayment])).rows,[{texts:100,voice_seconds:0}]);
    assert.equal(Number((await db.query('select source_telegram_id from public.payment_requests where id=$1',[receiptPayment])).rows[0].source_telegram_id),123456789);
    await db.query('select public.review_chat_payment($1,$2,true,\'RECEIPT-TEST-123\')',[receiptPayment,receiptClient]);
    assert.equal((await db.query('select status from public.payment_requests where id=$1',[receiptPayment])).rows[0].status,'approved');
    assert.equal((await db.query('select count(*)::int n from public.credit_lots where payment_id=$1',[receiptPayment])).rows[0].n,1,'approval must not duplicate provisional credits');
    await db.exec('rollback');
    await db.exec('begin; set local role service_role;');
    assert.equal((await db.query("select * from public.claim_telegram_support_chat('test-connection',91234,55)")).rows.length,1);
    assert.equal((await db.query("select * from public.claim_telegram_support_chat('test-connection',91234,56)")).rows.length,0);
    await db.exec("update public.telegram_support_chats set last_message_id=55,lease_token=null,lease_until=null where connection_id='test-connection'");
    assert.equal((await db.query("select * from public.claim_telegram_support_chat('test-connection',91234,55)")).rows.length,0);
    assert.equal((await db.query("select * from public.claim_telegram_support_chat('test-connection',91234,56)")).rows.length,1);
    await db.exec('rollback');
    const policyTests = readFileSync(new URL('../supabase/tests/rls.sql', import.meta.url), 'utf8');
    await db.exec(policyTests.replace('rollback;', () => `
      reset role;
      set local role authenticated;
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
      insert into public.conversations(id,client_id,therapist_id) values('00000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000003',-1) returning id;
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);

      reset role;
      set local role authenticated;
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
      insert into storage.objects(bucket_id,name) values ('voice-notes','00000000-0000-4000-8000-000000000004/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000006');
      do $$ begin
        if exists(select 1 from storage.objects) then raise exception 'FAIL: unpublished upload readable'; end if;
        begin
          insert into storage.objects(bucket_id,name) values ('voice-notes','00000000-0000-4000-8000-000000000004/00000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-000000000006');
          raise exception 'FAIL: forged upload owner accepted';
        exception when insufficient_privilege then null; end;
      end $$;
      insert into public.messages(conversation_id,sender_id,audio_url,duration_seconds) values ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','/api/voice?key=00000000-0000-4000-8000-000000000004%2F00000000-0000-4000-8000-000000000001%2F00000000-0000-4000-8000-000000000006&storage=supabase',30);
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
      do $$ begin
        if not exists(select 1 from storage.objects) then raise exception 'Recipient cannot read voice'; end if;
        delete from storage.objects;
        if not exists(select 1 from storage.objects) then raise exception 'FAIL: recipient deleted voice'; end if;
      end $$;
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
      do $$ begin
        if exists(select 1 from storage.objects) then raise exception 'FAIL: unrelated user can read voice'; end if;
        begin
          insert into storage.objects(bucket_id,name) values ('voice-notes','00000000-0000-4000-8000-000000000004/00000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-000000000006');
          raise exception 'FAIL: unrelated user can upload voice';
        exception when insufficient_privilege then null; end;
      end $$;

      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
      select public.touch_activity();
      do $$ begin
        if not exists(select 1 from public.practitioners where id=-1 and last_seen_at=now()) then raise exception 'Heartbeat did not reach practitioner directory'; end if;
      end $$;
      select public.mark_conversation_read('00000000-0000-4000-8000-000000000004',(select id from public.messages where conversation_id='00000000-0000-4000-8000-000000000004' order by created_at desc limit 1));
      do $$ begin
        if public.unread_message_count()<>0 then raise exception 'Read reset did not clear incoming messages'; end if;
      end $$;
      insert into public.messages(conversation_id,sender_id,audio_url,duration_seconds) values('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000002','/api/voice?key=00000000-0000-4000-8000-000000000004%2F00000000-0000-4000-8000-000000000002%2F00000000-0000-4000-8000-000000000008&storage=supabase',2);
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
      do $$ begin
        begin
          perform public.mark_conversation_read('00000000-0000-4000-8000-000000000004',(select id from public.messages limit 1));
          raise exception 'FAIL: unrelated user reset conversation';
        exception when raise_exception then if sqlerrm like 'FAIL:%' then raise; end if; end;
      end $$;
      reset role;
      insert into realtime.messages(id, extension) values (1, 'broadcast');
      set local role authenticated;
      select set_config('realtime.topic','call:00000000-0000-4000-8000-000000000004',true);
      do $$ begin
        if exists(select 1 from realtime.messages) then raise exception 'FAIL: unrelated user can receive signaling'; end if;
        begin
          insert into realtime.messages(id,extension) values (2,'broadcast');
          raise exception 'FAIL: unrelated user can send signaling';
        exception when insufficient_privilege then null; end;
      end $$;
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
      do $$ begin
        if not exists(select 1 from realtime.messages) then raise exception 'Participant cannot receive signaling'; end if;
      end $$;
      insert into realtime.messages(id,extension) values (2,'broadcast');

      select set_config('realtime.topic','typing:00000000-0000-4000-8000-000000000004',true);
      do $$ begin
        if not exists(select 1 from realtime.messages) then raise exception 'Participant cannot receive activity'; end if;
      end $$;
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
      do $$ begin
        if exists(select 1 from realtime.messages) then raise exception 'FAIL: unrelated user read activity'; end if;
        begin
          insert into realtime.messages(id,extension) values(3,'broadcast');
          raise exception 'FAIL: unrelated user sent activity';
        exception when insufficient_privilege then null; end;
      end $$;
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
      select set_config('realtime.topic','messages:00000000-0000-4000-8000-000000000001',true);
      do $$ begin
        if not exists(select 1 from realtime.messages) then raise exception 'User cannot join own message topic'; end if;
      end $$;
      select set_config('realtime.topic','messages:00000000-0000-4000-8000-000000000003',true);
      do $$ begin
        if exists(select 1 from realtime.messages) then raise exception 'FAIL: user can join another message topic'; end if;
      end $$;
      reset role;
      insert into public.platform_config(key,value) values('telegram_admin_ids','100099');
      insert into public.telegram_accounts(user_id,telegram_id,chat_id) values ('00000000-0000-4000-8000-000000000001',100001,100001);
      insert into public.appointments(id,client_id,therapist_id,starts_at,medium,price,client_name,phone,consent_at)
        select '00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001',id,now()+interval '3 days','online',1200,'Test client','+251911111111',now() from public.practitioners where user_id='00000000-0000-4000-8000-000000000002';
      do $$ begin
        if (select count(*) from public.notification_jobs where kind='appointment') <> 4 then raise exception 'Booking must queue both recipients and channels'; end if;
        if not exists(select 1 from public.notification_jobs where kind='admin_booking' and admin_chat_id=100099 and path='/admin') then raise exception 'Admin booking alert missing'; end if;
        if not exists(select 1 from public.notification_jobs where kind='message' and recipient='00000000-0000-4000-8000-000000000002') then raise exception 'Message notification sent to wrong user'; end if;
        if exists(select 1 from public.notification_jobs where summary like '%private test%') then raise exception 'Message contents leaked into alert'; end if;
      end $$;
      update public.appointments set status='confirmed' where id='00000000-0000-4000-8000-000000000010';
      do $$ begin
        if (select count(*) from public.notification_jobs where kind='reminder') <> 8 then raise exception 'Both reminder windows must be queued for both users and channels'; end if;
      end $$;
      set local role authenticated;
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
      do $$ begin
        if (select count(*) from public.appointments) <> 1 then raise exception 'Client cannot read own appointment'; end if;
        if (select count(*) from public.telegram_accounts) <> 1 then raise exception 'Client cannot read own connection'; end if;
        begin
          update public.appointments set price=0;
          raise exception 'FAIL: client forged booking price';
        exception when insufficient_privilege then null; end;
        begin
          update public.telegram_accounts set telegram_id=123;
          raise exception 'FAIL: client forged Telegram identity';
        exception when insufficient_privilege then null; end;
        begin
          perform * from public.claim_notification_jobs();
          raise exception 'FAIL: client claimed delivery jobs';
        exception when insufficient_privilege then null; end;
        begin
          perform * from public.notification_jobs;
          raise exception 'FAIL: client read delivery queue';
        exception when insufficient_privilege then null; end;
      end $$;
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
      do $$ begin
        if (select count(*) from public.appointments) <> 1 then raise exception 'Therapist cannot read session contact details'; end if;
        if exists(select 1 from public.telegram_accounts) then raise exception 'FAIL: therapist read client Telegram identity'; end if;
      end $$;
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
      do $$ begin
        if exists(select 1 from public.appointments) then raise exception 'FAIL: unrelated user read appointment contact details'; end if;
      end $$;
      reset role;
      set local role service_role;
      do $$ declare first_count integer; second_count integer; begin
        select count(*) into first_count from public.claim_notification_jobs();
        select count(*) into second_count from public.claim_notification_jobs();
        if first_count = 0 or second_count > 0 then raise exception 'Job lease failed to prevent duplicate claims'; end if;
      end $$;
      rollback;
    `));
    await db.exec(`begin;
      insert into auth.users(id) values('00000000-0000-4000-8000-000000000091');
      insert into public.payment_requests(user_id,kind,principal_cents,fee_cents,method,reference) values('00000000-0000-4000-8000-000000000091','text',30000,1500,'telebirr','qa-admin-delivery');
      do $test$ begin if (select count(*) from public.notification_jobs where admin_email='dawitaynalem92@gmail.com' and kind='admin_payment')<>1 then raise exception 'Missing queued admin email';end if;end $test$;
      update public.payment_requests set status='approved' where reference='qa-admin-delivery';
      do $test$ begin if (select count(*) from public.notification_jobs where admin_email='dawitaynalem92@gmail.com' and kind='admin_payment')<>2 then raise exception 'Missing approved-purchase email';end if;end $test$;
      rollback;`);
    await db.exec(`begin;
      insert into auth.users(id) values
       ('00000000-0000-4000-8000-000000000071'),('00000000-0000-4000-8000-000000000072');
      insert into public.practitioners(id,user_id,profile,approved) overriding system value values
       (7,'00000000-0000-4000-8000-000000000072','{}',true);
      insert into public.conversations(id,client_id,therapist_id) values
       ('00000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000071',7);
      insert into public.terms_acceptances(user_id,audience,version) values
       ('00000000-0000-4000-8000-000000000071','client','2026-10-03.2');
      insert into public.platform_config(key,value) values ('telegram_admin_ids','12345') on conflict(key) do update set value=excluded.value;
      set local role service_role;
      select public.submit_chat_payment('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000074','combined','telebirr','example/receipt',repeat('a',64),0);
      do $test$ begin
       if not exists(select 1 from public.notification_jobs where channel='telegram' and dedupe_key='admin_payment:00000000-0000-4000-8000-000000000074:pending:12345') then
        raise exception 'Receipt job missing'; end if;
       begin
        perform public.request_refund('00000000-0000-4000-8000-000000000071',
          (select id from public.credit_lots where payment_id='00000000-0000-4000-8000-000000000074'),null,'telebirr','0900000001');
        raise exception 'FAIL: provisional refund allowed';
       exception when raise_exception then if sqlerrm like 'FAIL:%' then raise; end if; end;
      end $test$;
      reset role;
      set local role authenticated;
      select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000071',true);
      insert into public.messages(conversation_id,sender_id,text)
       select '00000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000071','Text fixture' from generate_series(1,100);
      insert into public.messages(conversation_id,sender_id,audio_url,duration_seconds) values
       ('00000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000071',
        '/api/voice?key=00000000-0000-4000-8000-000000000073%2F00000000-0000-4000-8000-000000000071%2F00000000-0000-4000-8000-000000000075&storage=supabase',3600);
      reset role;
      set local role service_role;
      do $test$ begin
       if (public.therapist_wallet_snapshot(7)->>'pending')::bigint<>76500 or
          (public.therapist_wallet_snapshot(7)->>'available')::bigint<>0 then raise exception 'Wrong provisional commission'; end if;
      end $test$;
      select public.review_chat_payment('00000000-0000-4000-8000-000000000074','00000000-0000-4000-8000-000000000072',false,null);
      do $test$ begin
       if not exists(select 1 from public.wallets where user_id='00000000-0000-4000-8000-000000000071' and debt_cents=102000) then raise exception 'Wrong balance due'; end if;
      end $test$;
      reset role;
      set local role authenticated;
      do $test$ begin
       begin
        insert into public.messages(conversation_id,sender_id,text) values ('00000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000071','Blocked');
        raise exception 'FAIL: debt did not pause messages';
       exception when raise_exception then if sqlerrm not like 'Messaging is paused%' then raise; end if; end;
      end $test$;
      reset role;
      set local role service_role;
      select public.submit_chat_payment('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000076','text','telebirr','example/repayment',repeat('b',64),102000);
      do $test$ begin
       if exists(select 1 from public.credit_lots where payment_id='00000000-0000-4000-8000-000000000076') then raise exception 'Repayment was activated before approval'; end if;
      end $test$;
      select public.review_chat_payment('00000000-0000-4000-8000-000000000076','00000000-0000-4000-8000-000000000072',true,' verified-123 ');
      do $test$ declare payout uuid; begin
       if exists(select 1 from public.wallets where debt_cents>0) then raise exception 'Repayment failed'; end if;
       if not exists(select 1 from public.credit_lots where payment_id='00000000-0000-4000-8000-000000000076' and texts=100) then raise exception 'Repayment package missing'; end if;
       if (public.therapist_wallet_snapshot(7)->>'available')::bigint<>76500 then raise exception 'Wrong verified commission'; end if;
       if (public.admin_chat_finances()->>'commission')::bigint<>25500 then raise exception 'Wrong platform commission'; end if;
       if (public.admin_chat_finances()->>'collected')::bigint<>133500 then raise exception 'Wrong cash collected'; end if;
       payout:=public.request_therapist_cashout(7,'telebirr','0900000001',76500);
       if (public.therapist_wallet_snapshot(7)->>'available')::bigint<>0 then raise exception 'Cashout not reserved'; end if;
       perform public.review_therapist_cashout(payout,'00000000-0000-4000-8000-000000000072',true,'cashout-test');
       if (public.admin_chat_finances()->>'therapistOwed')::bigint<>0 then raise exception 'Cashout not deducted from payable total'; end if;
      end $test$;
      reset role;
      set constraints all immediate;
      rollback;`);
    const result = await db.query('select count(*)::int as count from public.messages');
    assert.equal(result.rows[0].count, 0, 'test fixtures must roll back');
  } finally { await db.close(); }
});
