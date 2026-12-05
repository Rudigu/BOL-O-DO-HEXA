import { createClient } from 'npm:@supabase/supabase-js@2';
import { buscarFixturesPorData, type ApiFootballFixture } from '../_shared/apiFootball.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
};

interface LigaPrefRow {
  usar: boolean;
  liga: string;
  api_league_id: number;
  campeonato_bolao: string;
  prioridade: number;
  max_jogos_dia: number;
  vale_a_partir_de: string | null;
}

async function autorizarRequisicao(
  req: Request,
  supabaseAdmin: ReturnType<typeof createClient>,
): Promise<boolean> {
  const cronSecret = Deno.env.get('CRON_SECRET');
  const headerSecret = req.headers.get('x-cron-secret');
  if (cronSecret && headerSecret && headerSecret === cronSecret) {
    return true;
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return false;
  }
  const token = authHeader.slice(7);
  const { data: userData, error: authErr } = await supabaseAdmin.auth.getUser(token);
  if (authErr || !userData.user) {
    return false;
  }

  const { data: jogador } = await supabaseAdmin
    .from('jogadores')
    .select('papel, ativo')
    .eq('auth_user_id', userData.user.id)
    .maybeSingle();

  return Boolean(jogador && jogador.ativo && jogador.papel === 'admin');
}

function formatDateSaoPaulo(offsetDays = 0): string {
  const target = new Date(Date.now() + offsetDays * 86400 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target);
  return parts;
}

function getHoraMinutoSaoPaulo(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const apiKey = Deno.env.get('API_FOOTBALL_KEY') ?? '';

    if (!supabaseUrl || !serviceRoleKey || !apiKey) {
      return new Response(
        JSON.stringify({ error: 'Variáveis SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY ou API_FOOTBALL_KEY ausentes.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const autorizado = await autorizarRequisicao(req, supabaseAdmin);
    if (!autorizado) {
      return new Response(
        JSON.stringify({ error: 'Não autorizado.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const { data: prefs, error: prefErr } = await supabaseAdmin
      .from('ligas_preferencias')
      .select('usar, liga, api_league_id, campeonato_bolao, prioridade, max_jogos_dia, vale_a_partir_de')
      .eq('usar', true);
    if (prefErr) throw prefErr;

    const ligasAtivas = (prefs ?? []) as LigaPrefRow[];
    const prefsPorLiga = new Map<number, LigaPrefRow[]>();
    for (const p of ligasAtivas) {
      const lista = prefsPorLiga.get(p.api_league_id) ?? [];
      lista.push(p);
      prefsPorLiga.set(p.api_league_id, lista);
    }

    // Plano grátis da API-Football: hoje, +1 dia e +2 dias (apenas 3 chamadas no total)
    const datas = [0, 1, 2].map((d) => formatDateSaoPaulo(d));
    const sugestoes: Array<Record<string, unknown>> = [];

    for (const dataIso of datas) {
      const fixtures = await buscarFixturesPorData(apiKey, dataIso);
      const candidatos: Array<{ fx: ApiFootballFixture; pref: LigaPrefRow }> = [];

      for (const fx of fixtures) {
        const opcoes = prefsPorLiga.get(fx.league.id);
        if (!opcoes || opcoes.length === 0) continue;

        const validas = opcoes
          .filter((o) => !o.vale_a_partir_de || dataIso >= o.vale_a_partir_de)
          .sort((a, b) => (b.vale_a_partir_de ?? '').localeCompare(a.vale_a_partir_de ?? ''));
        const pref = validas[0];
        if (!pref) continue;

        const horaSp = getHoraMinutoSaoPaulo(fx.fixture.date);
        if (horaSp < '08:00' || horaSp > '23:59') continue;

        candidatos.push({ fx, pref });
      }

      candidatos.sort((a, b) => {
        if (a.pref.prioridade !== b.pref.prioridade) {
          return a.pref.prioridade - b.pref.prioridade;
        }
        return a.fx.fixture.date.localeCompare(b.fx.fixture.date);
      });

      const contagemLiga = new Map<number, number>();
      let contagemDia = 0;

      for (const { fx, pref } of candidatos) {
        if (contagemDia >= 30) break;
        const jaNaLiga = contagemLiga.get(pref.api_league_id) ?? 0;
        if (jaNaLiga >= pref.max_jogos_dia) continue;

        contagemLiga.set(pref.api_league_id, jaNaLiga + 1);
        contagemDia += 1;

        sugestoes.push({
          api_fixture_id: fx.fixture.id,
          data_hora: fx.fixture.date,
          liga_nome: pref.liga,
          campeonato_bolao: pref.campeonato_bolao,
          mandante: fx.teams.home.name,
          visitante: fx.teams.away.name,
          prioridade: pref.prioridade,
        });
      }
    }

    if (sugestoes.length > 0) {
      const { error: upsErr } = await supabaseAdmin
        .from('sugestoes_jogos')
        .upsert(sugestoes, { onConflict: 'api_fixture_id' });
      if (upsErr) throw upsErr;
    }

    return new Response(
      JSON.stringify({ datasConsultadas: datas, sugestoesSalvas: sugestoes.length }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
