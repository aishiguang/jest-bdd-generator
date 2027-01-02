Feature: values

Scenario Outline: values
  Given a value <value>
  Then its text is <text>

Examples:
| value | text |
| true | "true" |
| null | "null" |
| -1.5 | "-1.5" |
| "it's" | "it's" |
| "say \\"hi\\"" | "hi" |
| {"n": 1} | "[object Object]" |
| [1, 2] | "1,2" |
| 'a' | "a" |
| "a \| b" | "a \| b" |
|  | "undefined" |
