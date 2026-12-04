import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  buscarFixturesPorIds,
  extrairPlacarComProrrogacao,
} from '../_shared/apiFootball.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
};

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

    let jogoIdsFiltro: string[] | null = null;
    try {
      const body = await req.json();
      if (Array.isArray(body?.jogoIds) && body.jogoIds.length > 0) {
        jogoIdsFiltro = body.jogoIds.map(String);
      }
    } catch {
      // body vazio é esperado em chamadas via cron
    }

    const limiteBuscaIso = new Date(Date.now() - 115 * 60 * 1000).toISOString();
    let query = supabaseAdmin
      .from('jogos')
      .select('id, api_fixture_id, gols_mandante_manual, gols_visitante_manual')
      .not('api_fixture_id', 'is', null)
      .in('status', ['agendado', 'ao_vivo']);

    if (jogoIdsFiltro) {
      query = query.in('id', jogoIdsFiltro);
    } else {
      query = query.lte('data_hora', limiteBuscaIso);
    }

    const { data: pendentes, error: pendentesErr } = await query;
    if (pendentesErr) throw pendentesErr;

    if (!pendentes || pendentes.length === 0) {
      return new Response(
        JSON.stringify({ consultados: 0, atualizados: 0, palpitesRecalculados: 0 }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const fixtureIds = Array.from(
      new Set(
        pendentes
          .map((j) => Number(j.api_fixture_id))
          .filter((id) => Number.isFinite(id)),
      ),
    );

    const fixtures = await buscarFixturesPorIds(apiKey, fixtureIds);
    const mapaFixture = new Map(fixtures.map((f) => [f.fixture.id, f]));
    const agoraIso = new Date().toISOString();

    let atualizados = 0;
    let palpitesRecalculados = 0;

    for (const jogo of pendentes) {
      const fx = mapaFixture.get(Number(jogo.api_fixture_id));
      if (!fx) continue;

      const extraido = extrairPlacarComProrrogacao(fx);
      const temManual =
        jogo.gols_mandante_manual !== null && jogo.gols_visitante_manual !== null;

      if (extraido.encerrado && extraido.golsMandante !== null && extraido.golsVisitante !== null) {
        const updatePayload: Record<string, unknown> = {
          status_api: extraido.statusShort,
          gols_mandante_api: extraido.golsMandante,
          gols_visitante_api: extraido.golsVisitante,
          placar_buscado_em: agoraIso,
        };
        if (!temManual) {
          updatePayload.gols_mandante = extraido.golsMandante;
          updatePayload.gols_visitante = extraido.golsVisitante;
          updatePayload.status = 'encerrado';
        }
        const { error: updErr } = await supabaseAdmin
          .from('jogos')
          .update(updatePayload)
          .eq('id', jogo.id);
        if (updErr) throw updErr;

        const { data: recalcCount, error: rpcErr } = await supabaseAdmin.rpc('recalcular_jogo', {
          p_jogo_id: jogo.id,
        });
        if (rpcErr) throw rpcErr;

        atualizados += 1;
        palpitesRecalculados += Number(recalcCount ?? 0);
      } else {
        await supabaseAdmin
          .from('jogos')
          .update({
            status_api: extraido.statusShort,
            placar_buscado_em: agoraIso,
            status: ['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE'].includes(extraido.statusShort)
              ? 'ao_vivo'
              : 'agendado',
          })
          .eq('id', jogo.id);
      }
    }

    return new Response(
      JSON.stringify({
        consultados: pendentes.length,
        atualizados,
        palpitesRecalculados,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
