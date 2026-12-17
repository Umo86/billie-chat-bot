-- One registration per knowledge base. Copying a bot reuses the original object.
create unique index if not exists sources_billiedb_kb_file_idx on billie.sources(knowledge_base_id,file_key)
 where file_key like 'supabase:%';
-- Supersede the preview-only global index after the replacement exists.
drop index if exists billie.sources_billiedb_file_idx;
