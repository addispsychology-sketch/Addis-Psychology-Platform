type DirectoryUser = {id:string;email?:string;phone?:string;user_metadata?:Record<string,unknown>};
type TelegramAccount = {user_id:string;telegram_id:number|string;verified_phone?:string|null};
type ClientBooking = {client_id:string;client_name?:string;phone?:string;starts_at?:string};
export type AdminClient = {id:string;name:string;email?:string;phone?:string;telegram_id:number|string|null;booking_count:number;unmatched_receipts?:number;receipt_reference?:string};

// Identity comes from the verified Telegram mapping, never editable profile metadata.
export function adminClients(users:DirectoryUser[],accounts:TelegramAccount[],bookings:ClientBooking[]):AdminClient[] {
 const telegram=new Map(accounts.map(account=>[account.user_id,account]));
 const appointments=new Map<string,ClientBooking[]>();
 for(const booking of bookings){const rows=appointments.get(booking.client_id)||[];rows.push(booking);appointments.set(booking.client_id,rows);}
 return users.map(user=>{
  const account=telegram.get(user.id),rows=appointments.get(user.id)||[];
  const latest=[...rows].sort((a,b)=>String(b.starts_at||'').localeCompare(String(a.starts_at||'')))[0];
  const profileName=typeof user.user_metadata?.full_name==='string'?user.user_metadata.full_name.trim():'';
  const name=profileName&&!['member','telegram member'].includes(profileName.toLowerCase())?profileName:latest?.client_name|| (account?'Telegram client':'Member');
  return {id:user.id,name,email:user.email&&!/@telegram\.addis\.invalid$/i.test(user.email)?user.email:undefined,
   phone:account?.verified_phone||latest?.phone||user.phone||undefined,telegram_id:account?.telegram_id||null,booking_count:rows.length};
 });
}

type ClientPayment = {user_id:string;kind:string;status:string;principal_cents:number;fee_cents?:number;debt_component_cents?:number;source_telegram_id?:number|string|null;reference?:string};
export function clientPurchases(payments:ClientPayment[],clientID:string){
 const rows=payments.filter(payment=>payment.user_id===clientID);
 const packages=rows.filter(payment=>['text','voice','combined','comprehensive','live30','live60'].includes(payment.kind));
 return {total:rows.length,approved:packages.filter(payment=>payment.status==='approved').length,
  pending:rows.filter(payment=>payment.status==='pending').length,
  verifiedCents:rows.filter(payment=>payment.status==='approved').reduce((sum,payment)=>sum+payment.principal_cents+(payment.fee_cents||0)+(payment.debt_component_cents||0),0)};
}

export function paymentMatchesClient(payment:ClientPayment,users:AdminClient[],query:string){
 const user=users.find(user=>user.id===payment.user_id);
 return [payment.reference,payment.user_id,payment.source_telegram_id,user?.name,user?.email,user?.phone,user?.telegram_id]
  .some(value=>String(value??'').toLowerCase().includes(query.trim().toLowerCase()));
}
