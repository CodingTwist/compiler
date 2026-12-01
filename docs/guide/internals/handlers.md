# Commands and handlers

The dispatcher picks a handler by the node's `type`.

<Diagram name="Backend_Walk" />

Handlers never import each other. To compile a child body (an `if` branch, a click command), a
handler makes a scratch `CodegenContext` with the same dispatcher and dispatches into it. A
one-line result goes inline; a longer one becomes a child function.

## Diagrams

<Diagram name="Emit_Pattern" />

<Diagram name="Recursion" />
