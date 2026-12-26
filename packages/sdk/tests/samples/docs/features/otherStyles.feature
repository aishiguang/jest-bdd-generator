Feature: otherStyles

Scenario Outline: column that is not in a step
  Given a user <user>

Examples:
| user | age |
| 1 | 1 |
| 1 | 20 |

Scenario Outline: variable
  Given a number <a>

Examples:
| a |
| 1 |
| 2 |

Scenario Outline: as const
  Given a number <a>

Examples:
| a |
| 1 |
| 2 |

Scenario Outline: arrays
  Given a number <a>

Examples:
| a |
| 1 |
| 2 |

Scenario Outline: template
  Given a number <a>

Examples:
| a |
| 1 |
| 2 |

Scenario Outline: variable with a failure
  Given a number <a>

Examples:
| a |
| 1 |
| 20 |

Scenario Outline: title with $a
  Given a number <a>

Examples:
| a |
| 1 |
| 2 |

Scenario Outline: number with an exponent
  Given a number <a>

Examples:
| a |
| 1e0 |

Scenario: step in a loop
  Given a thing
  Then it is in a loop

Scenario: step in an else block
  Given a thing
  Then it is in an else block

Scenario: step in a try block
  Given a thing in a try block

Scenario: step with a table
  Given a thing with a table
    | a | b |

Scenario: step with a text block
  Given a thing with a text block
    """
    text
    """
