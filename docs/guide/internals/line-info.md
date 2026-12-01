# Line info

Every emitted line carries a `LineInfo`: its leading `execute` clauses, what it does to entities,
which functions it calls, whether it returns. The passes read this, not the command text. A
line emitted without it is unknown and blocks every pass around it.
