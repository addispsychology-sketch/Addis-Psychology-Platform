import assert from 'node:assert/strict';
export async function testAndroidPush(db){
 const client='00000000-0000-4000-8000-000000008001',therapist='00000000-0000-4000-8000-000000008002',room='00000000-0000-4000-8000-000000008003',device='00000000-0000-4000-8000-000000008004';
 await db.exec('begin');
 try{
  await db.query('insert into auth.users(id) values($1),($2)',[client,therapist]);
  await db.query("insert into public.practitioners(id,user_id,approved,profile) overriding system value values(-8001,$1,true,'{}')",[therapist]);
  await db.query('insert into public.conversations(id,client_id,therapist_id) values($1,$2,-8001)',[room,client]);
  assert.equal((await db.query("select has_table_privilege('authenticated','public.push_devices','select') allowed")).rows[0].allowed,false);
  assert.equal((await db.query("select has_function_privilege('authenticated','public.register_push_device(uuid,uuid,text,boolean)','execute') allowed")).rows[0].allowed,false);
  await db.exec('set local role service_role');
  const register=(user,id,token,opt=true)=>db.query('select public.register_push_device($1,$2,$3,$4)',[user,id,token,opt]);
  await register(client,device,'token-one'.repeat(4));await register(client,device,'token-two'.repeat(4));
  assert.equal((await db.query('select count(*)::int n from public.push_devices where user_id=$1',[client])).rows[0].n,1,'rotating a token must update one installation');
  await register(therapist,therapist,'therapist-token'.repeat(3));
  await db.exec('reset role');
  const message=(await db.query("insert into public.messages(conversation_id,sender_id,text) values($1,$2,'A private clinical message') returning id",[room,therapist])).rows[0].id;
  const jobs=(await db.query("select recipient,summary,push_data from public.notification_jobs where channel='fcm' and kind='message'")).rows;
  assert.deepEqual(jobs,[{recipient:client,summary:'You have a new message.',push_data:{messageId:message,conversationId:room}}]);
  assert.ok(!JSON.stringify(jobs).includes('clinical'));
  const call=(await db.query('insert into public.live_calls(conversation_id,client_id,therapist_id,therapist_user_id,caller_id) values($1,$2,-8001,$3,$2) returning id',[room,client,therapist])).rows[0].id;
  assert.deepEqual((await db.query("select recipient from public.notification_jobs where channel='fcm' and kind='call'")).rows,[{recipient:therapist}],'only the other participant should ring');
  await db.query("update public.live_calls set state='accepted' where id=$1",[call]);
  assert.equal((await db.query("select count(*)::int n from public.notification_jobs where channel='fcm' and kind='call'")).rows[0].n,3,'accepted updates both participants');
  await db.query("update public.live_calls set state='accepted' where id=$1",[call]);
  assert.equal((await db.query("select count(*)::int n from public.notification_jobs where channel='fcm' and kind='call'")).rows[0].n,3,'heartbeats must not queue duplicate call pushes');
  await db.exec('set local role service_role');
  const claimed=(await db.query('select * from public.claim_notification_jobs()')).rows;
  assert.equal(claimed.filter(row=>row.channel==='fcm').length,4);
  assert.equal((await db.query('select * from public.claim_notification_jobs()')).rows.length,0,'another worker cannot claim the same leased jobs');
  await register(client,device,'token-two'.repeat(4),false);
  await db.exec('reset role');
  await db.query("insert into public.messages(conversation_id,sender_id,text) values($1,$2,'Another private message')",[room,therapist]);
  assert.equal((await db.query("select count(*)::int n from public.notification_jobs where channel='fcm' and kind='message'")).rows[0].n,1,'disabled installations should create no new push work');
  await db.query("insert into public.account_status(user_id,status) values($1,'suspended')",[client]);
  await db.exec('set local role service_role; savepoint expected_error');
  await assert.rejects(()=>register(client,device,'blocked-token'.repeat(3)),/unavailable/);await db.exec('rollback to savepoint expected_error');
 }finally{await db.exec('reset role; rollback');}
}
