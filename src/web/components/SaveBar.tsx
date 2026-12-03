import { type ButtonState, StatefulButton } from "@/components/motion/button/stateful";

/** Sticky bar at the bottom of an editing page: a submit button, and whether there are unsaved changes or the result. */
export function SaveBar({
  state,
  dirty,
  savedOk,
  error,
}: {
  state: ButtonState;
  dirty: boolean;
  savedOk: boolean;
  error: string | null;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
      <StatefulButton type="submit" state={state} loadingText="Saving" successText="Saved" errorText="Failed">
        Save changes
      </StatefulButton>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : savedOk ? (
        <p role="status" className="text-sm text-brand">
          Changes saved.
        </p>
      ) : null}
      {dirty && !error ? <p className="text-sm text-muted-foreground">Unsaved changes</p> : null}
    </div>
  );
}
