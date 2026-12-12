import ts from 'typescript-eslint'
export default [{files:['**/*.ts'],languageOptions:{parser:ts.parser},plugins:{'@typescript-eslint':ts.plugin},rules:{'no-debugger':'error','no-dupe-else-if':'error','no-duplicate-case':'error','no-unreachable':'error','no-unsafe-finally':'error','@typescript-eslint/no-unused-vars':['warn',{argsIgnorePattern:'^_'}]}}]
