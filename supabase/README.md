# Supabase, API-Football & Android — Bolão do Hexa

Configuração do banco PostgreSQL, carga histórica da planilha de 2026, automação da API-Football, autenticação dos amigos e empacotamento Android (Capacitor).

## 1. Criar o projeto gratuito
1. Acesse [supabase.com](https://supabase.com) e crie um novo projeto (região `sa-east-1` / São Paulo recomendada).
2. Copie **Project URL** e **anon public key** em *Project Settings → API*.

## 2. Aplicar as migrações
No **SQL Editor** do painel do Supabase (ou via Supabase CLI `supabase db push`), execute em ordem:
1. [`supabase/migrations/0001_initial_schema.sql`](migrations/0001_initial_schema.sql)
2. [`supabase/migrations/0002_api_football_and_history.sql`](migrations/0002_api_football_and_history.sql)
3. [`supabase/migrations/0003_multi_bolao_and_auth.sql`](migrations/0003_multi_bolao_and_auth.sql) (estrutura preparada para multi-bolão `boloes` / `bolao_membros`, RPC de vínculo por e-mail e agregação mensal)

## 3. Importar o histórico completo de 2026
Gere o script SQL idempotente a partir da planilha `.xlsx` oficial (e valide 0 divergências nos cálculos):

```bash
pnpm import:planilha "/caminho/para/Bolão_do_Hexa_2026.xlsx" --sql-out supabase/seed/import_2026.sql
```

Em seguida, execute `supabase/seed/import_2026.sql` no banco (ex.: via `psql "$DATABASE_URL" -f supabase/seed/import_2026.sql`). Ele carrega o bolão padrão, os membros, 2.796 jogos, 20.349 palpites, saldos de campeonatos, mural dos campeões, ligas de `Preferências` e aliases de `De-Para`.

## 4. Liberar os 7 amigos no login
No **SQL Editor** do Supabase, cadastre primeiro o e-mail do administrador (`Rodrigo`):

```sql
update public.jogadores
   set email = 'seu-email@exemplo.com'
 where nome = 'Rodrigo';
```

Depois disso, ao entrar no app Web com esse e-mail (por Magic Link ou senha), você poderá cadastrar e atualizar os e-mails dos demais amigos diretamente na tela **Perfil → Acesso dos amigos**. No painel do Supabase (*Authentication → URL Configuration*), adicione a URL do seu site em **Redirect URLs** para que o Magic Link funcione sem erro.

## 5. Configurar Edge Functions da API-Football (`v3.football.api-sports.io`)
1. Cadastre os segredos no Supabase:

```bash
supabase secrets set API_FOOTBALL_KEY="sua-chave-api-football" CRON_SECRET="um-segredo-forte"
```

2. Faça o deploy das duas Edge Functions:

```bash
supabase functions deploy sync-placares --no-verify-jwt
supabase functions deploy sync-sugestoes --no-verify-jwt
```

3. (Opcional) Agende pulsos automáticos no SQL Editor com `pg_cron` + `pg_net` a cada 15 minutos para `sync-placares` (enviando o cabeçalho `x-cron-secret`) e 1x ao dia para `sync-sugestoes` — mantendo o consumo bem abaixo do limite de 100 requisições/dia do plano gratuito.

## 6. Conectar ao aplicativo Web
```bash
cp apps/web/.env.example apps/web/.env.local
```

Preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. Sem essas variáveis, o app roda em **modo demonstração local** usando os dados reais extraídos de 04/12/2026.

## 7. Gerar APK de teste e AAB para a Play Store (Android)
O projeto Android nativo já está configurado em `apps/web/android/` com a paleta e o ícone da marca.

```bash
# 1. Compila o Web App, aplica o tema escuro/ícone Android e sincroniza com o Capacitor
pnpm android:sync

# 2. Gerar APK de teste (para instalar direto no celular dos amigos)
cd apps/web/android && ./gradlew assembleDebug

# 3. Gerar pacote AAB assinado para publicar na Google Play Store no futuro
cd apps/web/android && ./gradlew bundleRelease
```
