-- Allow logged-in users to upload & view images in the aurakart-designs bucket
create policy "Public read aurakart-designs" on storage.objects
  for select using (bucket_id = 'aurakart-designs');

create policy "Authenticated upload aurakart-designs" on storage.objects
  for insert with check (bucket_id = 'aurakart-designs' and auth.role() = 'authenticated');
