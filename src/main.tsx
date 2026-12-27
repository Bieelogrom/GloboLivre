import { lazy, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api';
import { CONFIG_PADRAO, type Config } from './comum/config';
import type { Aberto } from './comum/projeto';
import { Configuracoes } from './telas/Configuracoes';
import { Inicio } from './telas/Inicio';
import './estilo.css';

// O globo é pesado: só é carregado quando um projeto abre, para a tela inicial aparecer logo.
const Globo = lazy(() => import('./telas/Globo'));

function App({ inicial }: { inicial: Config }) {
  const [config, setConfig] = useState(inicial);
  const [configurando, setConfigurando] = useState(false);
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const configurar = () => setConfigurando(true);
  return (
    <>
      {!aberto ? <Inicio config={config} aoAbrir={setAberto} aoConfigurar={configurar} /> : (
        <Suspense fallback={<p className="carregando">Abrindo o globo…</p>}>
          <Globo key={aberto.caminho} inicial={aberto.projeto} aoSair={() => setAberto(null)} aoConfigurar={configurar} />
        </Suspense>
      )}
      {configurando && <Configuracoes config={config} aoFechar={() => setConfigurando(false)}
        mudar={(p) => { setConfig((c) => ({ ...c, ...p })); void api.mudarConfig(p).catch(console.error); }} />}
    </>
  );
}
void api.config().catch(() => CONFIG_PADRAO).then((c) => createRoot(document.getElementById('raiz')!).render(<App inicial={c} />));
