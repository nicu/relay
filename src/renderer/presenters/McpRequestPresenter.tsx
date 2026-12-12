import type { ReactNode } from 'react';
import type { RuleToken as RuleTokenData } from '../../shared/rules/text';
import {
  Facts,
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
  /** In words; its keys drawn when it's a `KeyedTextContainer`. */
  summary: ReactNode;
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
    <div data-testid="mcp-request" className={styles.request}>
      <Facts
        testId="mcp-request-facts"
        small
        items={[
          { label: 'Client', value: <Text variant="body">{clientLabel}</Text> },
          { label: 'Tool', value: <Text variant="mono">{tool}</Text> },
          { label: 'Summary', value: <Text variant="body">{summary}</Text> },
        ]}
      />
      {replaces.length > 0 && (
        <Notice testId="mcp-request-replaces" icon="warning" tone="warning">
          Replaces: {replaces.join(', ')}
        </Notice>
      )}
      {argsJson !== undefined && (
        <div className={styles.details}>
          <FoldButton
            testId="mcp-request-details"
            expanded={detailsOpen}
            onToggle={onToggleDetails}
          >
            Details
          </FoldButton>
          {detailsOpen && (
            <>
              {rules.map((rule, index) => (
                <div
                  data-testid="mcp-request-rule"
                  key={index}
                  className={styles.rule}
                >
                  <Text testId="mcp-request-rule-name" variant="label">
                    {rule.name}
                  </Text>
                  <RuleSentence>
                    {rule.tokens.map((token, at) => (
                      <RuleToken
                        testId={{ id: 'rule-token', 'data-kind': token.kind }}
                        key={at}
                        kind={token.kind}
                      >
                        {token.text}
                      </RuleToken>
                    ))}
                  </RuleSentence>
                </div>
              ))}
              <Prose testId="mcp-request-args">
                <ProseCodeBlock language="json">{argsJson}</ProseCodeBlock>
              </Prose>
            </>
          )}
        </div>
      )}
      {error && (
        <span role="alert">
          <Text testId="mcp-request-error" variant="error">
            {error}
          </Text>
        </span>
      )}
    </div>
  );
}
