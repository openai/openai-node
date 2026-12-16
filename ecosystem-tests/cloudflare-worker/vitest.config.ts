import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['tests/*.ts'],
		// The streaming example tests load modules in an isolated node:vm context.
		execArgv: ['--experimental-vm-modules'],
		testTimeout: 60_000,
	},
});
