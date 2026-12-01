-- Allow the host alert sent when an email still fails after a retry (kind 'send_failure').
alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check check (kind in
  ('invite','reminder','clarification','waitlist','final','escalation','file_error','unmatched_notice','send_failure','reply','auto_reply'));
