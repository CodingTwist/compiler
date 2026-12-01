import "reflect-metadata";
import type {
  ConfiguredModule,
  DatapackModule,
  ModuleClass,
  ModuleMetadata,
  ModuleRef,
} from "./module.interface";

const MODULE_META = Symbol("datapack:module");
const MODULE_FACTORY = Symbol("datapack:module-factory");

/**
 * Marks a class as a datapack module, like NestJS's `@Module`.
 *
 * ```ts
 * @Module({ name: "timer", area: true, activeByDefault: true })
 * export class TimerModule implements DatapackModule { ... }
 *
 * @Module({ imports: [TimerModule, GreetingModule] })
 * export class AppModule {}
 * ```
 */
export function Module(meta: ModuleMetadata): ClassDecorator {
  return (target) => {
    Reflect.defineMetadata(MODULE_META, meta, target);
  };
}

/** Read back the metadata attached by {@link Module}; throws if absent. */
export function getModuleMetadata(target: ModuleClass): ModuleMetadata {
  const meta = Reflect.getMetadata(MODULE_META, target) as
    | ModuleMetadata
    | undefined;
  if (!meta) {
    throw new Error(
      `${target.name ?? "Module"} is missing @Module(...) metadata - did you forget the decorator?`,
    );
  }
  return meta;
}

/**
 * Builds a {@link ConfiguredModule} from metadata and an instance, for config factories:
 *
 * ```ts
 * export const Door = (cfg: DoorConfig) =>
 *   defineModule({ name: `door_${cfg.id}`, env: cfg.env }, new DoorFeature(cfg));
 * ```
 */
export function defineModule(
  metadata: ModuleMetadata,
  instance: DatapackModule,
): ConfiguredModule {
  return { __configured: true, metadata, instance };
}

/** True when `ref` is a {@link ConfiguredModule} rather than a module class. */
export function isConfiguredModule(ref: ModuleRef): ref is ConfiguredModule {
  return (ref as ConfiguredModule).__configured === true;
}

/**
 * Builds `target`'s instance with `create` instead of `new target()`, for decorators built on
 * {@link Module} such as `@CustomItem`.
 *
 * Such modules register before plain ones, so any module can read what they register.
 * @internal
 */
export function setModuleFactory(
  target: ModuleClass,
  create: () => DatapackModule,
): void {
  Reflect.defineMetadata(MODULE_FACTORY, create, target);
}

/** The factory set by {@link setModuleFactory}, if any. @internal */
export function getModuleFactory(
  ref: ModuleRef,
): (() => DatapackModule) | undefined {
  return isConfiguredModule(ref)
    ? undefined
    : (Reflect.getMetadata(MODULE_FACTORY, ref) as
        | (() => DatapackModule)
        | undefined);
}
