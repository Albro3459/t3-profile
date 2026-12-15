const responses = JSON.parse(process.env.FAKE_ANTHROPIC_RESPONSES);

globalThis.fetch = async (_url, { headers }) => {
  const { status, body } = responses[headers.Authorization.replace("Bearer ", "")];
  return new Response(JSON.stringify(body), { status });
};
