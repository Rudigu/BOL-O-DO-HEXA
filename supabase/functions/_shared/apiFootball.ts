export interface ApiFootballFixture {
  fixture: {
    id: number;
    date: string;
    status: {
      short: string;
      long?: string;
    };
  };
  league: {
    id: number;
    name: string;
    season?: number;
  };
  teams: {
    home: { id?: number; name: string };
    away: { id?: number; name: string };
  };
  goals: {
    home: number | null;
    away: number | null;
  };
  score?: {
    fulltime?: { home: number | null; away: number | null };
    extratime?: { home: number | null; away: number | null };
    penalty?: { home: number | null; away: number | null };
  };
}

export interface PlacarExtraido {
  encerrado: boolean;
  statusShort: string;
  golsMandante: number | null;
  golsVisitante: number | null;
}

const STATUS_ENCERRADOS = new Set(['FT', 'AET', 'PEN']);

export function extrairPlacarComProrrogacao(fx: ApiFootballFixture): PlacarExtraido {
  const statusShort = fx.fixture?.status?.short ?? 'NS';
  const encerrado = STATUS_ENCERRADOS.has(statusShort);

  if (!encerrado) {
    return { encerrado: false, statusShort, golsMandante: null, golsVisitante: null };
  }

  // Na API-Football, goals.home/goals.away em FT/AET/PEN já inclui prorrogação e exclui disputa de pênaltis.
  const home =
    fx.goals?.home ??
    fx.score?.extratime?.home ??
    fx.score?.fulltime?.home ??
    null;
  const away =
    fx.goals?.away ??
    fx.score?.extratime?.away ??
    fx.score?.fulltime?.away ??
    null;

  return {
    encerrado: home !== null && away !== null,
    statusShort,
    golsMandante: home,
    golsVisitante: away,
  };
}

export async function buscarFixturesPorIds(
  apiKey: string,
  fixtureIds: number[],
): Promise<ApiFootballFixture[]> {
  const resultados: ApiFootballFixture[] = [];
  const tamanhoLote = 20;

  for (let i = 0; i < fixtureIds.length; i += tamanhoLote) {
    const lote = fixtureIds.slice(i, i + tamanhoLote);
    const url = `https://v3.football.api-sports.io/fixtures?ids=${lote.join('-')}&timezone=America/Sao_Paulo`;
    const resp = await fetch(url, {
      headers: {
        'x-apisports-key': apiKey,
      },
    });
    if (!resp.ok) {
      throw new Error(`API-Football retornou HTTP ${resp.status}`);
    }
    const body = (await resp.json()) as { response?: ApiFootballFixture[]; errors?: unknown };
    if (Array.isArray(body.response)) {
      resultados.push(...body.response);
    }
  }

  return resultados;
}

export async function buscarFixturesPorData(
  apiKey: string,
  dataIso: string,
): Promise<ApiFootballFixture[]> {
  const url = `https://v3.football.api-sports.io/fixtures?date=${dataIso}&timezone=America/Sao_Paulo`;
  const resp = await fetch(url, {
    headers: {
      'x-apisports-key': apiKey,
    },
  });
  if (!resp.ok) {
    throw new Error(`API-Football retornou HTTP ${resp.status}`);
  }
  const body = (await resp.json()) as { response?: ApiFootballFixture[] };
  return Array.isArray(body.response) ? body.response : [];
}
