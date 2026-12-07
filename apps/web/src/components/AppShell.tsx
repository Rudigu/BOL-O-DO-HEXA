import type { ReactNode } from 'react';
import { Award, Target, Trophy, User } from 'lucide-react';
import { useBolao } from '../data/store';

export type AbaAtiva = 'ranking' | 'palpites' | 'mural' | 'perfil';

interface AppShellProps {
  aba: AbaAtiva;
  onChangeAba: (aba: AbaAtiva) => void;
  titulo: string;
  meta: string;
  children: ReactNode;
}

const ABAS: Array<{ id: AbaAtiva; label: string; Icon: typeof Trophy }> = [
  { id: 'ranking', label: 'Ranking', Icon: Trophy },
  { id: 'palpites', label: 'Palpites', Icon: Target },
  { id: 'mural', label: 'Mural', Icon: Award },
  { id: 'perfil', label: 'Perfil', Icon: User },
];

export function AppShell({ aba, onChangeAba, titulo, meta, children }: AppShellProps) {
  const { tema, jogadorAtual } = useBolao();
  const baseUrl = import.meta.env.BASE_URL;
  const simboloSrc =
    tema === 'claro'
      ? `${baseUrl}brand/simbolo-claro.svg`
      : `${baseUrl}brand/simbolo-escuro.svg`;

  return (
    <div className="min-h-screen flex flex-col bg-bg text-ink">
      <header className="sticky top-0 z-30 border-b border-borda bg-bg/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={simboloSrc}
              alt="Bolão do Hexa"
              className="h-9 w-9 shrink-0 rounded-lg"
            />
            <div className="min-w-0">
              <h1 className="font-bebas text-[28px] leading-none text-ouro truncate">
                {titulo}
              </h1>
              <p className="text-xs text-ink2 truncate">{meta}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <nav
              aria-label="Navegação principal"
              className="hidden md:flex items-center gap-1 rounded-xl border border-borda bg-sup p-1"
            >
              {ABAS.map(({ id, label, Icon }) => {
                const ativo = aba === id;
                return (
                  <button
                    key={id}
                    id={`nav-desktop-${id}`}
                    type="button"
                    onClick={() => onChangeAba(id)}
                    aria-current={ativo ? 'page' : undefined}
                    className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
                      ativo
                        ? 'bg-sup2 text-ouro'
                        : 'text-ink2 hover:text-ink hover:bg-sup2/50'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            <button
              id="header-player-chip"
              type="button"
              onClick={() => onChangeAba('perfil')}
              className="flex items-center gap-2 rounded-full border border-borda bg-sup px-3 py-1.5 text-xs font-semibold text-ink hover:border-ouro-esc transition-colors cursor-pointer"
              title="Trocar jogador ou abrir perfil"
            >
              <span className="h-2 w-2 rounded-full bg-verde" aria-hidden="true" />
              <span>{jogadorAtual.nome}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-5 pb-24 sm:px-6 md:pb-10">
        {children}
      </main>

      <nav
        aria-label="Navegação inferior"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-borda bg-bg/95 backdrop-blur-sm md:hidden pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          {ABAS.map(({ id, label, Icon }) => {
            const ativo = aba === id;
            return (
              <button
                key={id}
                id={`nav-mobile-${id}`}
                type="button"
                onClick={() => onChangeAba(id)}
                aria-current={ativo ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  ativo ? 'text-ouro' : 'text-mudo hover:text-ink2'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
