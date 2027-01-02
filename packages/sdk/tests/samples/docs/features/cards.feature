Feature: cards

Scenario Outline: states
  Given a card is <state> to <person>

Examples:
| state | person |
| "addressed" | "Bob" |
| "sent" | "Bob" |
| "sent" | "Eve" |

Scenario Outline: address
  Given a card is addressed to <person>

Examples:
| person |
| "Bob" |
| "Eve" |
