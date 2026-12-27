# Protótipo de desempenho

Janela mínima com o globo, para decidir se Electron e CesiumJS atendem ao GloboLivre. Não é o programa final.

```powershell
npm install
node node_modules/electron/install.js
npm start        # abre a janela
npm run medir    # mede os quatro cenários, cerca de 70 segundos
```

## Resultado de 2026-12-26

Ryzen 5 5500, Radeon RX 580, 16 GB de RAM, monitor de 60 Hz, janela de 1584 × 861. Uma execução por cenário, com os
mapas já em cache. O voo dura 12 segundos e é sempre o mesmo.

| Cenário | Quadros/s | Processador por quadro (p95) | Memória privada (pico) | Globo pronto |
|---|---|---|---|---|
| Só o mapa | 58,9 | 3,3 ms | 844 MB | 3,8 s |
| Com relevo | 60 | 5,0 ms | 911 MB | 0,8 s |
| Com 10 mil marcadores | 60 | 3,4 ms | 1.013 MB | 0,9 s |
| Relevo e marcadores | 60 | 6,2 ms | 1.118 MB | 0,8 s |

- 60 quadros/s é o teto do monitor. O orçamento por quadro é de 16,7 ms; o tempo da placa de vídeo não foi medido.
- A meta de memória era 1 GB: os dois cenários com marcadores passaram um pouco dela.
- Mapa: OpenStreetMap. Relevo: Terrain Tiles (AWS Open Data). O servidor do OpenStreetMap não serve para uso pesado.
