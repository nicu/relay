import { Text } from '../primitives';

export function PageHeaderPresenter({ title }: { title: string }) {
  return (
    <Text variant="title" as="h1">
      {title}
    </Text>
  );
}
