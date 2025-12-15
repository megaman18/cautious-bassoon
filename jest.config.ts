import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  moduleFileExtensions: ['js', 'json', 'ts'],
  moduleNameMapper: {
    '^@config/(.*)$': '<rootDir>/src/config/$1',
    '^@common/(.*)$': '<rootDir>/src/common/$1',
    '^@events/(.*)$': '<rootDir>/src/events/$1',
    '^@tenant/(.*)$': '<rootDir>/src/tenant/$1',
    '^@orders/(.*)$': '<rootDir>/src/modules/orders/$1'
  },
  collectCoverage: false,
  coverageDirectory: './coverage'
};

export default config;

