/** On native, render the normal app copy and make no PostHog request. */
export function usePromptExperiment(_showPrompt: boolean): "control" | "treatment" | "pending" {
  return "control";
}

export const useItemsExperiment = usePromptExperiment;
