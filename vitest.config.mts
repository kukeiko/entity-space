import swc from "unplugin-swc";
import { defaultClientConditions, defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

const sourceCondition = "@entity-space/source";

export default defineConfig({
    resolve: { conditions: [sourceCondition, ...defaultClientConditions] },
    ssr: { resolve: { conditions: [sourceCondition, ...defaultServerConditions] } },
    test: {
        coverage: { reporter: ["html", "json-summary"], include: ["packages/*/src/**/*.ts"] },
        setupFiles: ["./test/custom-matchers.ts"],
        typecheck: { tsconfig: "./tsconfig.json" },
        projects: [
            {
                extends: true,
                test: {
                    name: "lib",
                    include: ["packages/*/src/**/*.test.ts", "test/**/*.test.ts"],
                    exclude: ["packages/angular/**", "packages/nestjs/**"],
                    typecheck: { include: ["test/**/*.test-d.ts"] },
                },
            },
            {
                extends: true,
                plugins: [
                    swc.vite({
                        jsc: {
                            parser: { syntax: "typescript", decorators: true },
                            transform: { legacyDecorator: true, decoratorMetadata: true },
                        },
                    }),
                ],
                test: {
                    name: "nestjs",
                    include: ["packages/nestjs/src/**/*.test.ts"],
                },
            },
        ],
    },
});
