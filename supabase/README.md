# Supabase — Bolão do Hexa

Configuração do banco PostgreSQL, autenticação e regras de segurança (RLS) no plano gratuito do Supabase.

## 1. Criar o projeto gratuito
1. Acesse [supabase.com](https://supabase.com) e crie um novo projeto (região `sa-east-1` / São Paulo é recomendada para menor latência).
2. Copie **Project URL** e **anon public key** em *Project Settings → API*.

## 2. Aplicar o schema inicial
No **SQL Editor** do painel do Supabase (ou via Supabase CLI `supabase db push`), execute integralmente o arquivo:

- [`supabase/migrations/0001_initial_schema.sql`](migrations/0001_initial_schema.sql)

O script cria:
- Tabelas `temporadas`, `jogadores`, `campeonatos`, `rodadas`, `jogos`, `palpites`, `mvp_rodadas`, `campeonatos_resultados` e `pontos_mensais_historico`.
- Trigger anti-cola `trg_palpites_bloquear_apos_fechamento`, que impede criar ou editar palpites após `jogos.fecha_em` (exceto `admin`).
- Políticas RLS em todas as tabelas: antes do fechamento do jogo, cada participante enxerga apenas o próprio palpite; após o fechamento, os palpites de todos ficam visíveis.
- Views `v_ranking_temporada` e `v_mural_campeoes`.

## 3. Conectar ao aplicativo Web
Crie o arquivo `apps/web/.env.local` a partir de `apps/web/.env.example`:

```bash
cp apps/web/.env.example apps/web/.env.local
```

Preencha:

```env
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_ANON_KEY=sua-chave-anon-publica
```

Sem essas variáveis, o app roda automaticamente em **modo de demonstração local** usando os dados reais de 2026 do guia da marca e persistência no `localStorage`.
