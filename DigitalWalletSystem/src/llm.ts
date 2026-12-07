export interface StatementQuery {
  type: number;
  counterparty?: string;
  from?: string;
  to?: string;
}

export async function parseStatementQuestion(question: string): Promise<StatementQuery | null> {
  if (process.env.LLM_PROVIDER !== "mock") {
    // A real provider can implement this same interface; SQL is never generated or executed by the model.
  }
  const text = question.toLowerCase();
  const date = text.match(/(\d{4}-\d{2}-\d{2})/g);
  let type: number | null = null;
  if (text.includes("how much") && (text.includes("sent") || text.includes("send"))) type = 1;
  else if (text.includes("how much") && (text.includes("received") || text.includes("receive"))) type = 2;
  else if (text.includes("largest") || text.includes("biggest")) type = 3;
  else if (text.includes("number") || text.includes("how many")) type = 4;
  if (!type) return null;
  const counterparty = text.match(/(?:to|from)\s+([a-z][a-z ]+?)(?:\s+(?:last|in|from|between)\b|$)/i)?.[1]?.trim();
  let from = date?.[0];
  let to = date?.[1] || date?.[0];
  if (!from) {
    const now = new Date();
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    from = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth()+1).padStart(2,"0")}-01`;
    to = `${monthEnd.getFullYear()}-${String(monthEnd.getMonth()+1).padStart(2,"0")}-${String(monthEnd.getDate()).padStart(2,"0")}`;
  }
  return {
    type,
    counterparty,
    from,
    to,
  };
}

export async function explainRisk(ruleName: string, transfers: unknown[]) {
  if (process.env.LLM_PROVIDER === "mock") {
    return {
      label: "review",
      explanation: `This transfer matched ${ruleName}. It needs review based on the recent wallet activity.`
    };
  }
  return { label: "review", explanation: `The rule ${ruleName} requires review of this transfer.` };
}
