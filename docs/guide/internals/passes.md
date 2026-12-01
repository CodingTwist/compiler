# Output passes

Run in this order on the rendered files. Each can be turned off in `optimize`.

| Pass          | Does                                                               |
| ------------- | ------------------------------------------------------------------ |
| `inline`      | Folds one-command and single-caller private functions into callers |
| `group`       | Moves lines sharing an `execute` prefix into one call              |
| `dedupe`      | Identical private functions share one file                         |
| `inferTypes`  | Adds `type=` when a tag only ever belongs to one entity type       |
| `internReads` | Score reads used twice in `/compute` go in one provider file       |

## Diagrams

<Diagram name="Output_Passes" />
