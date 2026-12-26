Feature: Reports agree with Jest

Scenario: all the samples as one big project
    Given the features and tests of the SDK, the demo and the samples in one project
    When calling jbgen report, and running the same tests with Jest
    Then every example has the result of Jest in the report
    And only the known exceptions are different
