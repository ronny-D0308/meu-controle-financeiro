# Meu Controle Financeiro

Crie um app web de controle financeiro pessoal, em pt-BR, mobile-first, moeda BRL, datas dd/mm/aaaa.

STACK E LIMITES

- Somente frontend, dados em localStorage. Sem login, sem banco, sem Lovable Cloud, sem IA, sem imagens geradas.

- Não adicione nada além do pedido.

VISUAL

- Tema escuro único: fundo #0B0B0F, cards #16151D, roxo #8B5CF6 (destaque), texto #F4F4F5.

- Verde só para receita, vermelho só para despesa/atraso.

- Menu inferior no celular e lateral no desktop: Início, Despesas, Receitas.

DADOS

Lançamento: tipo (receita|despesa), descrição, valor, categoria, frequência (fixa|variável|parcelada), data ou dia do vencimento, mês inicial, nº de parcelas e parcelas já pagas (se parcelada).

- Fixa: repete todo mês a partir do mês inicial. Variável: só no mês da data. Parcelada (só despesa): repete até a última parcela e mostra "3/7".

- Status por mês: pendente ou pago/recebido.

- O valor de uma fixa pode ser ajustado em um mês sem alterar os outros.

Categorias de despesa: Moradia, Mercado, Transporte, Contas, Dívidas, Família, Lazer, Outros.

Categorias de receita: Salário, Extra, Outros.

TELAS

Seletor de mês no topo, válido para todas.

1. Início: cards de Receitas, Despesas, Saldo previsto e Falta pagar; gráfico de rosca por categoria; barras de receita x despesa dos últimos 6 meses; lista dos próximos vencimentos, com atrasados em destaque.

2. Despesas: lista com filtro (todas/fixas/variáveis/parceladas), marcar como paga, criar, editar, excluir com confirmação.

3. Receitas: igual, com filtro fixas/variáveis e marcar como recebida.

EXTRA

- Botões para exportar e importar backup em JSON.

- Comece sem dados de exemplo, com mensagem nas telas vazias.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/f364aa5a-2ccb-473d-bfcd-b58fa12a8f30).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
