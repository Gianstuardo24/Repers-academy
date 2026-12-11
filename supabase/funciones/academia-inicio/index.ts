// La puesta en marcha ya se hizo (primer administrador creado). Esta función queda desactivada.
Deno.serve(() => new Response(JSON.stringify({ error: 'Desactivada: la academia ya tiene administrador.' }), { status: 410, headers: { 'Content-Type': 'application/json' } }));
