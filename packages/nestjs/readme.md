# @entity-space/nestjs

NestJS integration for entity-space.

This package is compiled with plain `tsc` (not the Nest CLI), so Nest CLI plugins such as the `@nestjs/swagger` plugin do not run on its sources. Decorators the plugin would otherwise generate, such as `@ApiProperty()`, have to be written by hand.
