import type { RuleToken as RuleTokenData } from '../../shared/rules/text';
import {
  FoldButton,
  Notice,
  Prose,
  ProseCodeBlock,
  RuleSentence,
  RuleToken,
  Text,
} from '../primitives';
import styles from './McpRequestPresenter.module.css';

interface McpRequestPresenterProps {
  clientLabel: string;
  tool: string;
  summary: string;
  /** Rules this write would overwrite, already labelled (“Blocked” (built-in)). */
  replaces: string[];
  /** The rules it would save or import, each as its sentence. */
  rules: { name: string; tokens: RuleTokenData[] }[];
  /** The tool's arguments, pretty-printed; no Details block without them. */
  argsJson?: string;
  detailsOpen: boolean;
  onToggleDetails: () => void;
  /** Why approving or denying failed (expired, already decided). */
  error?: string;
}

/** An MCP write waiting for approval: who asks, what for, and exactly what. */
export function McpRequestPresenter({
  clientLabel,
  tool,
  summary,
  replaces,
  rules,
  argsJson,
  detailsOpen,
  onToggleDetails,
  error,
}: McpRequestPresenterProps) {
  return (
    <div className={styles.request}>
      <dl className={styles.facts}>
        <dt>
          <Text variant="meta">Client</Text>
        </dt>
        <dd>
          <Text variant="body">{clientLabel}</Text>
        </dd>
        <dt>
          <Text variant="meta">Tool</Text>
        </dt>
        <dd>
          <Text variant="mono">{tool}</Text>
        </dd>
        <dt>
          <Text variant="meta">Summary</Text>
        </dt>
        <dd>
          <Text variant="body">{summary}</Text>
        </dd>
      </dl>
      {replaces.length > 0 && (
        <Notice icon="warning" tone="warning">
          Replaces: {replaces.join(', ')}
        </Notice>
      )}
      {argsJson !== undefined && (
        <div className={styles.details}>
          <FoldButton expanded={detailsOpen} onToggle={onToggleDetails}>
            Details
          </FoldButton>
          {detailsOpen && (
            <>
              {rules.map((rule, index) => (
                <div key={index} className={styles.rule}>
                  <Text variant="label">{rule.name}</Text>
                  <RuleSentence>
                    {rule.tokens.map((token, at) => (
                      <RuleToken key={at} kind={token.kind}>
                        {token.text}
                      </RuleToken>
                    ))}
                  </RuleSentence>
                </div>
              ))}
              <Prose>
                <ProseCodeBlock language="json">{argsJson}</ProseCodeBlock>
              </Prose>
            </>
          )}
        </div>
      )}
      {error && (
        <span role="alert">
          <Text variant="error">{error}</Text>
        </span>
      )}
    </div>
  );
}
