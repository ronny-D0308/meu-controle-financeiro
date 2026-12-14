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
- **Variáveis:** existem em um único mês, então a edição muda só esse lançamento.
- **"Valor só neste mês"** (fixas): ajusta apenas aquele mês, sem mudar os outros.

Como é feito: antes de gravar o valor novo, o valor antigo é copiado para cada mês anterior
(`keepPastAmounts` em `src/lib/finance.ts`, guardado em `mf_entry_months.amount`).
