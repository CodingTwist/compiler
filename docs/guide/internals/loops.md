# Loops

| Loop                                           | Compiles to                                     |
| ---------------------------------------------- | ----------------------------------------------- |
| Fixed count, small body, no `return` or macro  | Copies written in place (unrolled)              |
| `while` with no `.else()`                      | A function that calls itself while `cond` holds |
| `while` with `.else()`                         | Pass + exit functions; needs `return run`       |

## Diagrams

<Diagram name="Loop_Forms" />
