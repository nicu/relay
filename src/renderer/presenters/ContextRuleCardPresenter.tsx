import {
  Chip,
  RailSection,
  RuleSentence,
  RuleToken,
  Text,
} from '../primitives';
import type { ContextRuleView } from '../view-models/assistantContext';
import styles from './ContextRuleCardPresenter.module.css';

/** A rule chat's rule: its name, its sentence, On or Off, when it last matched. */
export function ContextRuleCardPresenter({ rule }: { rule: ContextRuleView }) {
  return (
    <RailSection testId="assistant-context-rule" label="Rule">
      <div className={styles.card}>
        <Text testId="assistant-context-rule-name" variant="heading">
          {rule.name}
        </Text>
        <RuleSentence
          testId="assistant-context-rule-sentence"
          dim={!rule.enabled}
        >
          {rule.tokens.map((token, index) => (
            <RuleToken key={index} kind={token.kind}>
              {token.text}
            </RuleToken>
          ))}
        </RuleSentence>
        <span className={styles.chips}>
          <Chip
            variant="outlined"
            testId="assistant-context-rule-state"
            title="State"
          >
            {rule.state}
          </Chip>
          <Text testId="assistant-context-rule-matched" variant="age">
            {rule.lastMatched}
          </Text>
        </span>
      </div>
    </RailSection>
  );
}
