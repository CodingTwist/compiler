# Build errors

A failing node, line or data file is recorded with its TS line and the build carries on. At the
end one `HelixBuildError` lists them all.

::: warning
1.20.1 has no `return run`. `elif`/`else` use a branch-number local there instead, and pass +
exit loops and score-returning functions fail the build.
:::

## Diagrams

<Diagram name="Codegen_Flow" />
