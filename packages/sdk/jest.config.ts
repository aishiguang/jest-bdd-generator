const config = {
  verbose: true,
  // The samples are the input of a test. Some of them fail on purpose.
  testPathIgnorePatterns: ['/node_modules/', '/tests/samples/'],
  transform: {
    '^.+\\.(ts|tsx)$': ['ts-jest', { tsconfig: 'tests/tsconfig.json' }]
  }
};

export default config;
