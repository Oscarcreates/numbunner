-- Starting catalogue, matching the Figma prices. Admins adjust prices in /admin.
insert into public.monthly_plans (country, country_name, plan, price_kobo, stock, sort) values
  ('US', 'United States', 'sms', 250000, 142, 1), ('US', 'United States', 'sms_calls', 420000, 142, 1),
  ('GB', 'United Kingdom', 'sms', 310000, 88, 2), ('GB', 'United Kingdom', 'sms_calls', 500000, 88, 2),
  ('CA', 'Canada', 'sms', 280000, 64, 3), ('CA', 'Canada', 'sms_calls', 460000, 64, 3),
  ('DE', 'Germany', 'sms', 340000, 41, 4), ('DE', 'Germany', 'sms_calls', 540000, 41, 4),
  ('NL', 'Netherlands', 'sms', 320000, 37, 5), ('NL', 'Netherlands', 'sms_calls', 510000, 37, 5),
  ('FR', 'France', 'sms', 330000, 29, 6), ('FR', 'France', 'sms_calls', 530000, 29, 6)
on conflict do nothing;

-- Quick OTP: US → TextVerified, everything else → 5sim.
-- provider_service / provider_country must match each provider's catalogue codes; the
-- 5-minute sync job refreshes cost_usd and stock.
insert into public.price_list (provider, service, provider_service, country, provider_country, cost_usd, price_kobo, stock) values
  ('textverified', 'whatsapp', 'whatsapp', 'US', 'US', 0.38, 85000, 96),
  ('5sim', 'whatsapp', 'whatsapp', 'GB', 'england', 0.50, 110000, 41),
  ('5sim', 'whatsapp', 'whatsapp', 'CA', 'canada', 0.40, 90000, 58),
  ('5sim', 'whatsapp', 'whatsapp', 'NL', 'netherlands', 0.42, 95000, 22),
  ('5sim', 'whatsapp', 'whatsapp', 'ID', 'indonesia', 0.20, 45000, 310),
  ('textverified', 'telegram', 'telegram', 'US', 'US', 0.27, 60000, 80),
  ('textverified', 'google', 'google', 'US', 'US', 0.20, 45000, 120),
  ('textverified', 'facebook', 'facebook', 'US', 'US', 0.16, 35000, 140),
  ('textverified', 'instagram', 'instagram', 'US', 'US', 0.18, 40000, 110),
  ('5sim', 'tiktok', 'tiktok', 'ID', 'indonesia', 0.13, 30000, 400),
  ('textverified', 'paypal', 'paypal', 'US', 'US', 0.40, 90000, 60),
  ('textverified', 'x', 'twitter', 'US', 'US', 0.22, 50000, 90),
  ('textverified', 'other', 'servicenotlisted', 'US', 'US', 0.31, 70000, 50)
on conflict do nothing;
