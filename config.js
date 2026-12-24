// Verbindung zum Supabase-Projekt „hegepilot“ (Region Frankfurt).
// Beide Werte dürfen öffentlich sein. Den Schutz der Daten übernimmt Row Level Security.
// NIEMALS einen Secret Key (sb_secret_...), service_role-Key oder das Datenbank-Passwort eintragen.
export const SUPABASE_URL = 'https://gfjzfpzeozwdsecyyicp.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_YCXNfXhwGT-5aRQIbBzy3g_GLOBn009';
// Cloudflare Turnstile („Bist du ein Mensch?“): nur der öffentliche Site-Key, leer = aus.
// Der geheime Schlüssel gehört ausschließlich nach Supabase.
export const TURNSTILE_SITE_KEY = '0x4AAAAAAHATtYAdExxJBi3z';
