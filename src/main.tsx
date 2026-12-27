import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api';
import { CONFIG_PADRAO, ESCALAS, type Config } from './comum/config';
import { definirSeparador, type Aberto } from './comum/projeto';
import { RedeLocal } from './telas/Avisos';
import { Configuracoes } from './telas/Configuracoes';
import { Inicio } from './telas/Inicio';
import { useAtalhos } from './telas/useAtalhos';
import './estilo.css';

// O globo é pesado: só é carregado quando um projeto abre, para a tela inicial aparecer logo.
const Globo = lazy(() => import('./telas/Globo'));

function App({ inicial }: { inicial: Config }) {
  const [config, setConfig] = useState(inicial);
  const [configurando, setConfigurando] = useState(false);
  // `bloqueados`: endereços da rede local que a pessoa não quis acessar; vale só enquanto o projeto está aberto.
  const [aberto, setAberto] = useState<(Aberto & { bloqueados?: string[] }) | null>(null);
  const configurar = () => setConfigurando(true);
  definirSeparador(config.separador); // antes das telas serem desenhadas
  const perguntar = !!aberto?.locais?.length && !aberto.bloqueados;
  // Dois cliques em um .globolivre: abre quando a tela estiver livre. Com o globo aberto, ele salva e sai antes.
  const livre = !aberto;
  useEffect(() => {
    if (!livre && !perguntar) return;
    const abrir = () => void api.abrirPendente().then((a) => { if (a) setAberto(a); }).catch(console.error);
    if (livre) abrir();
    return api.aoPedirAbertura(livre ? abrir : () => void api.sair().finally(() => setAberto(null)));
  }, [livre, perguntar]);
  useLayoutEffect(() => { document.documentElement.style.setProperty('--f', String(ESCALAS[config.fonte])); }, [config.fonte]);
  // Com um projeto aberto, quem cuida dos atalhos é o globo.
  useAtalhos(config.atalhos, aberto ? {} : { configuracoes: configurar });
  return (
    <>
      {!aberto ? <Inicio config={config} aoAbrir={setAberto} aoConfigurar={configurar} /> : perguntar ? (
        <RedeLocal enderecos={aberto.locais!} aoPermitir={() => setAberto({ ...aberto, locais: [] })} aoBloquear={() => setAberto({ ...aberto, bloqueados: aberto.locais })}
          aoCancelar={() => void api.sair().finally(() => setAberto(null))} />
      ) : (
        <Suspense fallback={<p className="carregando">Abrindo o globo…</p>}>
          <Globo key={aberto.caminho} config={config} inicial={aberto.projeto} caminho={aberto.caminho} bloqueados={aberto.bloqueados} aoSair={() => setAberto(null)} aoConfigurar={configurar} />
        </Suspense>
      )}
      {configurando && <Configuracoes config={config} aoFechar={() => setConfigurando(false)}
        mudar={(p) => { setConfig((c) => ({ ...c, ...p })); void api.mudarConfig(p).catch(console.error); }} />}
    </>
  );
}
void api.config().catch(() => CONFIG_PADRAO).then((c) => createRoot(document.getElementById('raiz')!).render(<App inicial={c} />));
