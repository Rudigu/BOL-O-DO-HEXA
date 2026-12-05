import { useState, type FormEvent } from 'react';
import { KeyRound, LogOut, Mail, RefreshCw } from 'lucide-react';
import { useBolao } from '../data/store';
import { supabase } from '../lib/supabase';

type ModoLogin = 'magic' | 'senha';

export function AuthGate() {
  const {
    tema,
    authCarregando,
    autenticado,
    contaVinculada,
    sessaoEmail,
    recarregarDados,
    sair,
  } = useBolao();

  const [modo, setModo] = useState<ModoLogin>('magic');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const baseUrl = import.meta.env.BASE_URL;
  const logoSrc =
    tema === 'claro'
      ? `${baseUrl}brand/logo-horizontal-claro.svg`
      : `${baseUrl}brand/logo-horizontal-escuro.svg`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;

    const emailLimpo = email.trim().toLowerCase();
    if (!emailLimpo) {
      setErro('Informe seu e-mail.');
      return;
    }

    setEnviando(true);
    setErro(null);
    setAviso(null);

    try {
      if (modo === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({
          email: emailLimpo,
          options: {
            emailRedirectTo: new URL(import.meta.env.BASE_URL, window.location.origin).toString(),
          },
        });
        if (error) throw error;
        setAviso(
          'Link de acesso enviado para o seu e-mail! Abra a mensagem neste aparelho para entrar.',
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: emailLimpo,
          password: senha,
        });
        if (error) throw error;
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg px-4 py-8 text-ink">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <img src={logoSrc} alt="Bolão do Hexa" className="h-14 w-auto" />
          <div>
            <h1 className="font-bebas text-3xl leading-none text-ouro">
              Entrar no Bolão do Hexa
            </h1>
            <p className="mt-1 text-xs text-ink2">
              Acesso exclusivo para os participantes liberados do grupo.
            </p>
          </div>
        </div>

        {authCarregando ? (
          <div className="hexa-card p-6 text-center text-sm text-ink2">
            Verificando sua sessão...
          </div>
        ) : autenticado && !contaVinculada ? (
          <div className="hexa-card p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">E-mail ainda não liberado</h2>
              <p className="text-xs text-ink2">
                Você entrou com <strong className="text-ouro-cl">{sessaoEmail}</strong>, mas este
                e-mail ainda não está vinculado a nenhum jogador do bolão.
              </p>
              <p className="text-xs text-ink2">
                Peça ao <strong className="text-ink">Rodrigo</strong> para cadastrar este e-mail em{' '}
                <code className="text-ouro-cl">Perfil → Acesso dos amigos</code>.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void recarregarDados()}
                className="hexa-btn-primary flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Tentar novamente</span>
              </button>

              <button
                type="button"
                onClick={() => void sair()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-borda bg-sup2 px-4 py-2.5 text-sm font-semibold text-ink2 hover:text-ink cursor-pointer"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sair</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="hexa-card p-5 space-y-4">
            <div className="grid grid-cols-2 rounded-xl border border-borda bg-bg p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setModo('magic');
                  setErro(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors cursor-pointer ${
                  modo === 'magic' ? 'bg-sup2 text-ouro' : 'text-ink2 hover:text-ink'
                }`}
              >
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Link no e-mail</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setModo('senha');
                  setErro(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors cursor-pointer ${
                  modo === 'senha' ? 'bg-sup2 text-ouro' : 'text-ink2 hover:text-ink'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span>E-mail e senha</span>
              </button>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink2">Seu e-mail</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="voce@exemplo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-borda bg-sup2 px-3.5 py-2.5 text-sm text-ink placeholder:text-mudo focus:border-ouro focus:outline-none"
                />
              </label>

              {modo === 'senha' && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-ink2">Senha</span>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="Sua senha"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    className="w-full rounded-xl border border-borda bg-sup2 px-3.5 py-2.5 text-sm text-ink placeholder:text-mudo focus:border-ouro focus:outline-none"
                  />
                </label>
              )}
            </div>

            {erro && (
              <p className="rounded-xl border border-vermelho/40 bg-[var(--hl-vermelho)] px-3 py-2 text-xs text-[var(--vermelho-txt)]">
                {erro}
              </p>
            )}

            {aviso && (
              <p className="rounded-xl border border-verde/40 bg-[var(--hl-verde)] px-3 py-2 text-xs text-[var(--verde-txt)]">
                {aviso}
              </p>
            )}

            <button
              type="submit"
              disabled={enviando}
              className="hexa-btn-primary w-full py-2.5 text-sm cursor-pointer"
            >
              {enviando
                ? 'Entrando...'
                : modo === 'magic'
                  ? 'Enviar link de acesso'
                  : 'Entrar'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
