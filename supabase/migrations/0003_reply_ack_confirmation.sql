-- Every guest reply gets an acknowledgement ('reply_ack'); every seated guest gets a table confirmation at close ('confirmation').
alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check check (kind in
  ('invite','reminder','clarification','waitlist','reply_ack','confirmation','final','escalation','file_error','unmatched_notice','send_failure','reply','auto_reply'));
