# GPU por Dentro

Site educacional sobre as placas de vídeo **GeForce**: um catálogo de todas as placas de desktop (1999 → RTX 50), **modelos 3D interativos** com cada componente explicado (o que é, como funciona, do que é feito e como a **oxidação** o afeta), lições de **química** para o ensino médio, um **simulador de oxidação** e uma **tabela periódica** dos materiais da GPU.

> Projeto sem afiliação com a NVIDIA. GeForce, RTX e GTX são marcas da NVIDIA Corporation.

## Páginas

| Página | O que tem |
|---|---|
| `index.html` | Início, linha do tempo das 13 arquiteturas |
| `catalogo.html` | 191 placas com busca, filtros e ordenação |
| `placa.html` | 22 modelos 3D: clique nas peças, vista explodida, camadas, modo didático |
| `quimica.html` | Oxirredução, corrosão, passivação, semicondutores, fabricação, calor |
| `simulador.html` | Umidade, temperatura, enxofre, maresia e tempo → a placa envelhece em 3D |
| `tabela.html` | Tabela periódica com os elementos usados numa GPU |
| `sobre.html` | Fontes, limitações e ideias futuras |

## Rodar localmente

Os arquivos são carregados com `fetch`, então é preciso um servidor (abrir o HTML direto não funciona):

```bash
python3 -m http.server 8000
# abra http://localhost:8000
```

## Publicar no GitHub Pages

1. Faça o merge deste branch na `main`.
2. No GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. O workflow `.github/workflows/pages.yml` valida os dados e publica o site a cada push na `main`.
4. O endereço será `https://<usuário>.github.io/<repositório>/`.

## Como editar o conteúdo

Todo o conteúdo fica em `data/`. Não é preciso mexer no código para:

- **Corrigir ou adicionar uma placa**: `data/gpus.json`. Campos: `nome`, `arq` (id da arquitetura), `ano`, `nm`, `nucleos`, `mem` (GB; 0.256 = 256 MB), `tipoMem`, `bits`, `tdp` (W ou `null`), e opcionalmente `interface`, `obs` e `modelo` (id do modelo 3D).
- **Textos dos componentes**: `data/components.json`.
- **Arquiteturas**: `data/architectures.json`.
- **Modelos 3D**: `data/models.json`. Cada modelo é uma configuração (comprimento do PCB, tipo de cooler, número de chips de memória, fases de VRM, conectores, saídas de vídeo...) que o gerador em `js/viewer/board-builder.js` transforma em 3D.

Depois de editar, rode a validação:

```bash
node scripts/validate-data.mjs
```

## Estrutura do código

```
js/common.js              cabeçalho, rodapé, carregamento dos JSON
js/viewer/viewer.js       cena 3D, câmera, seleção, rótulos, vista explodida
js/viewer/board-builder.js  gera a placa a partir da configuração
js/viewer/materials.js    materiais realistas, modo didático e aparência oxidada
js/viewer/textures.js     texturas desenhadas por código (PCB, chips, metal escovado)
js/oxidation-model.js     modelo qualitativo de oxidação do simulador
vendor/three/             three.js r170 (MIT), incluído para não depender de CDN
```

Sem etapa de build: HTML, CSS e JavaScript puros (módulos ES).

## Licenças

- three.js: MIT (`vendor/three/LICENSE`).
- Texturas: geradas por código.
- Logotipos NVIDIA e GeForce (`assets/logos/`, do Wikimedia Commons): marcas da NVIDIA Corporation, usadas apenas porque este é um trabalho escolar. Remova a pasta se o site for usado fora desse contexto.
