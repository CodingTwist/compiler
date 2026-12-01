# Building the AST

<Diagram name="Frontend" />

Each `ctx.<cmd>()` pushes one node. Methods are added to `FunctionContext` by their own file in
`commands/`, so the context class itself has no command methods.
