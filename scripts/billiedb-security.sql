create table billie_drizzle.backend_identity(backend text primary key);
insert into billie_drizzle.backend_identity values ('billiedb.umitbozdag.co.uk');
revoke all on schema billie,billie_drizzle from public,anon,authenticated;
revoke all on all tables in schema billie,billie_drizzle from public,anon,authenticated;
revoke execute on all functions in schema billie from public,anon,authenticated;
grant usage on schema billie,billie_drizzle to billiedb_app;
grant select on all tables in schema billie_drizzle to billiedb_app;
grant select,insert,update,delete on all tables in schema billie to billiedb_app;
revoke update,delete on billie.audit_log from billiedb_app;
grant usage,select on all sequences in schema billie to billiedb_app;
-- The only database caller is the server. Actor, bot and visitor scope
-- are checked there. Browser roles have no policies or schema access.
do $$
declare t text;
begin
 for t in select tablename from pg_tables where schemaname='billie' loop
 execute format('alter table billie.%I enable row level security',t);
 execute format('create policy server_only on billie.%I for all to billiedb_app using (true) with check (true)',t);
 end loop;
end $$;
