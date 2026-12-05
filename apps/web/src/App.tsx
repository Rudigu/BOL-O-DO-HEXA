import { useState } from 'react';
import { AppShell, type AbaAtiva } from './components/AppShell';
import { AuthGate } from './components/AuthGate';
import { BolaoProvider, useBolao } from './data/store';
import { formatarContagemRegressiva, formatarDataIsoCurta } from './lib/format';
import { MuralPage } from './pages/MuralPage';
import { PalpitesPage } from './pages/PalpitesPage';
import { PerfilPage } from './pages/PerfilPage';
import { RankingPage } from './pages/RankingPage';

function BolaoAppInterno() {
  const [aba, setAba] = useState<AbaAtiva>('ranking');
  const {
    temporada,
    jogos,
    mural,
    agoraMs,
    supabaseAtivo,
    authCarregando,
    autenticado,
    contaVinculada,
    erroOperacao,
    limparErro,
  } = useBolao();

  if (supabaseAtivo && (authCarregando || !autenticado || !contaVinculada)) {
    return <AuthGate />;
  }

  const proximoAberto = jogos
    .filter((j) => j.status === 'agendado' && new Date(j.fechaEm).getTime() > agoraMs)
    .sort((a, b) => new Date(a.fechaEm).getTime() - new Date(b.fechaEm).getTime())[0];

  const metaPorAba: Record<AbaAtiva, { titulo: string; meta: string }> = {
    ranking: {
      titulo: temporada.titulo,
      meta: `atualizado ${formatarDataIsoCurta(temporada.atualizadoEm)}`,
    },
    palpites: {
      titulo: 'Palpites',
      meta: proximoAberto
        ? `fecha em ${formatarContagemRegressiva(proximoAberto.fechaEm, agoraMs)}`
        : 'rodada encerrada',
    },
    mural: {
      titulo: 'Mural dos Campeões',
      meta: `${mural.titulos.length} campeonatos encerrados`,
    },
    perfil: {
      titulo: 'Perfil',
      meta: supabaseAtivo ? 'sincronizado com Supabase' : 'modo demonstração local',
    },
  };

  const atual = metaPorAba[aba];

  return (
    <AppShell aba={aba} onChangeAba={setAba} titulo={atual.titulo} meta={atual.meta}>
      {erroOperacao && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-vermelho/40 bg-[var(--hl-vermelho)] px-4 py-2.5 text-xs text-[var(--vermelho-txt)]">
          <span>{erroOperacao}</span>
          <button
            type="button"
            onClick={limparErro}
            className="font-semibold underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}
      {aba === 'ranking' && <RankingPage />}
      {aba === 'palpites' && <PalpitesPage />}
      {aba === 'mural' && <MuralPage />}
      {aba === 'perfil' && <PerfilPage />}
    </AppShell>
  );
}

export function App() {
  return (
    <BolaoProvider>
      <BolaoAppInterno />
    </BolaoProvider>
  );
}
export default App;
