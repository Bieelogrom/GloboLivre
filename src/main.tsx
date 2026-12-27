import { lazy, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Aberto } from './comum/projeto';
import { Inicio } from './telas/Inicio';
import './estilo.css';

// O globo é pesado: só é carregado quando um projeto abre, para a tela inicial aparecer logo.
const Globo = lazy(() => import('./telas/Globo'));

function App() {
  const [aberto, setAberto] = useState<Aberto | null>(null);
  if (!aberto) return <Inicio aoAbrir={setAberto} />;
  return (
    <Suspense fallback={<p className="carregando">Abrindo o globo…</p>}>
      <Globo key={aberto.caminho} inicial={aberto.projeto} aoSair={() => setAberto(null)} />
    </Suspense>
  );
}
createRoot(document.getElementById('raiz')!).render(<App />);
