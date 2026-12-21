# Regras do Minhas Finanças

Regras de negócio que a ferramenta deve sempre respeitar. Toda alteração no sistema precisa
manter estas regras; uma regra nova entra aqui com o próximo número.

## #1 — Valores editados não alteram o histórico, apenas os meses seguintes

Ao mudar o valor de uma conta que se repete, o valor novo vale a partir do mês em que a edição
foi feita (o mês aberto na tela). Os meses anteriores continuam com o valor antigo.

- **Despesas e receitas fixas:** o novo valor vale do mês editado em diante; os meses
  anteriores mantêm o valor que tinham.
- **Despesas parceladas:** o novo valor vale da parcela do mês editado em diante; as parcelas
  anteriores mantêm o valor que tinham.
- **Avulsas:** existem em um único mês, então a edição muda só esse lançamento.
- **"Valor só neste mês"** (fixas): ajusta apenas aquele mês, sem mudar os outros.

Como é feito: antes de gravar o valor novo, o valor antigo é copiado para cada mês anterior
(`keepPastAmounts` em `src/lib/finance.ts`, guardado em `mf_entry_months.amount`).

## #2 — O saldo de um mês passa para o próximo, mostrado separadamente

O saldo final de um mês (receitas − despesas, mais o que já vinha de antes) é levado para o mês
seguinte, a partir do primeiro mês com lançamentos. Ele nunca é somado escondido: a tela mostra
os números do mês e os números com o saldo anterior lado a lado.

- **Receitas do mês** e **Receitas + saldo positivo do mês anterior**.
- **Despesas do mês** e **Despesas + saldo negativo do mês anterior**.
- **Saldo do mês anterior**, **Saldo do mês** (só receitas − despesas do mês) e **Saldo previsto**
  (com o saldo anterior; é o valor que passa para o próximo mês).
- O Mapeamento de Contas começa nas receitas do mês mais o saldo positivo anterior; um saldo
  negativo anterior entra como primeira linha a descontar.

Como é feito: `carryInto` e `monthBalance` em `src/lib/finance.ts`. O saldo é previsto: conta
todos os lançamentos dos meses anteriores, pagos ou não.
- Mês fechado (regra #3) interrompe esse transporte automático: o saldo dele só passa adiante se
  o usuário aceitar, como o lançamento "Saldo do mês anterior" no mês seguinte.

## #3 — Mês fechado não pode ser alterado

O botão **Fechar mês**, ao lado do seletor de mês, bloqueia o mês aberto na tela.

- Ao fechar, é guardada uma cópia dos lançamentos do mês (valores, status, datas). O mês fechado
  passa a mostrar essa cópia: editar ou excluir depois uma fixa ou parcelada em outro mês não
  muda o mês fechado.
- Em mês fechado nada pode ser incluído, alterado, excluído ou marcado como pago/pendente.
  Também não entram lançamentos novos nele (formulário e importação de planilha).
- Se o mês fechar com saldo (receitas − despesas, mais o saldo anterior) diferente de zero, o
  usuário escolhe:
  - **Levar o saldo:** é criado no dia 1º do mês seguinte o lançamento "Saldo do mês anterior",
    como receita (saldo positivo) ou despesa (saldo negativo), já marcado como pago. Ele aparece
    como saldo anterior, separado das receitas e despesas do mês (regra #2).
  - **Não levar:** o mês fecha mesmo assim e o saldo fica nele, sem passar adiante.
- **Reabrir mês** desfaz o fechamento: a cópia é descartada, o mês volta a ser calculado pelas
  contas atuais e o "Saldo do mês anterior" criado no fechamento é removido.
- Contas pendentes de um mês fechado não aparecem como atrasadas nos meses seguintes.

Como é feito: `closeMonthData` e `reopenMonthData` em `src/lib/finance.ts`; tabela
`mf_closed_months` no Supabase.

## #4 — Despesas avulsas: gastos do dia a dia que não estavam programados

- **Avulsa** é o lançamento único, numa data (pão, garrafão de água, gasolina…). Substitui o
  antigo nome "Variável"; os lançamentos já existentes continuam iguais (valor interno
  `variavel`, sem mudança no banco). Vale para despesas e receitas.
- Só registra o que foi gasto: não existe orçamento reservado para avulsas.
- Avulsas têm um campo **Observação** opcional (até 500 caracteres) para detalhes do gasto
  (onde, por quê). Ele aparece na lista, no Mapeamento e na coluna "Observação" da planilha.
- Uma avulsa nova já nasce **paga** ("Já paguei" marcado); desmarque para deixar pendente.
- No Mapeamento de Contas, todas as despesas avulsas do mês ficam numa linha só,
  "Despesas avulsas (N)", com o total. Essa linha desconta o total de uma vez no saldo acumulado
  e abre a lista das compras ao ser tocada (cada compra tem Pagar/Editar). Ela não tem setas de
  ordem: fica depois das contas pendentes ordenadas e vai para o fim quando todas estão pagas.

Como é feito: `expenseRanking` em `src/lib/finance.ts` (linha `kind: "avulsas"`).

## #5 — Limpar meses anteriores: começar o controle a partir de um mês

- No menu lateral, **Limpar meses anteriores** apaga tudo o que é anterior ao mês escolhido.
  Antes de apagar, mostra o que vai acontecer e pede confirmação; não dá para desfazer (a dica é
  exportar o backup .json antes).
- Avulsas com data anterior e contas que terminaram antes do mês são apagadas.
- Fixas que começaram antes passam a começar no mês escolhido.
- Parceladas em andamento recomeçam no mês escolhido só com as parcelas que faltam (a 4/8 vira 1/5).
- Status de pago, valores ajustados (regra #1), meses fechados (regra #3) e o "Saldo do mês
  anterior" criado por eles também saem. Sem meses anteriores, o mês escolhido começa sem saldo
  anterior (regra #2).
- Nada do mês escolhido em diante muda.

Como é feito: `clearBeforeData` em `src/lib/finance.ts`.
