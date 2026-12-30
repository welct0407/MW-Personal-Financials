/**
 * The loan app's command services, one for each environment: its reading services do not have the page of partners. People's
 * sign-in tokens go to these addresses. The browser tests never use them, so a change of this file alone does not run them.
 */
export const LOAN_READ = {
  dev: 'https://mw-credit-app-command-dev-pvrgvyg3oq-as.a.run.app',
  prod: 'https://mw-credit-app-command-prod-pvrgvyg3oq-as.a.run.app',
} as const;
