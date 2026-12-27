import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { Editor } from '@monaco-editor/react';
import * as estree from 'prettier/plugins/estree';
import * as typescript from 'prettier/plugins/typescript';
import * as prettier from 'prettier/standalone';
import {
  FEATURE_NAME,
  genCommentsFromSource,
  genDocFromSource,
  genTestFromSource,
  getStepsFromSource,
  IGeneratedSource,
  TESTS_NAME
} from '../api/from-source';

// The fixed ids give a server and a browser the same class names. Otherwise the page has no styles at first.
const LineWrapper = styled('div').withConfig({ componentId: 'jbgen-generation-LineWrapper' })`
  display: flex;
  > * {
    flex: 1 1 auto;
  }
`;
const ColumnWrapper = styled('div').withConfig({ componentId: 'jbgen-generation-ColumnWrapper' })`
  display: flex;
  flex-direction: column;
`;

const Messages = styled('ul').withConfig({ componentId: 'jbgen-generation-Messages' })`
  margin: 1em 0;
  padding: 1em 1em 1em 2em;
  border: solid 1px #b3261e;
  border-radius: 0.4em;
  background: #fff0f3;
  color: #410e0b;
  white-space: pre-wrap;
`;

const SourceCodeEditor: React.FC<{
  updateHandler: (value: string) => void;
  type: 'typescript' | 'markdown';
  value: string;
}> = ({ updateHandler, type, value }) => {
  const handleFile: React.ChangeEventHandler<HTMLInputElement> = (evt) => {
    const file = evt.target.files?.[0];
    if (file) {
      void file.text().then(updateHandler);
    }
  };
  return (
    <ColumnWrapper>
      <input
        // Otherwise the browser ignores a file that is chosen again after it has changed on the disk.
        onClick={(evt) => {
          evt.currentTarget.value = '';
        }}
        onChange={handleFile}
        type="file"
      />
      <Editor value={value} height="40vh" language={type} onChange={(v) => updateHandler(v ?? '')} />
    </ColumnWrapper>
  );
};

/** The same messages as the ones of the commands. */
function getMessages({ warnings, reason }: IGeneratedSource): string[] {
  return [
    ...warnings.map((warning) => `Warning: ${warning}`),
    ...(reason ? [`Nothing to generate: ${reason}`] : [])
  ];
}

const formatInBrowser: typeof prettier.format = (code, options) =>
  prettier.format(code, { ...options, plugins: [estree, typescript] });

/** A web interface of the SDK. It gives the same code and messages as the `jbgen` commands. */
export const TestGeneration: React.FC<{
  testsSource?: string;
  featureSource?: string;
}> = ({ testsSource = '', featureSource = '' }) => {
  const [jestSource, setJestSource] = useState(testsSource);
  const [gherkinSource, setGherkinSource] = useState(featureSource);
  const [output, setOutput] = useState('');
  const [type, setType] = useState<'typescript' | 'markdown'>('typescript');
  const [messages, setMessages] = useState<string[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  // Formatting takes some time, and only the result of the last click counts.
  const lastRun = useRef(0);

  useEffect(() => setJestSource(testsSource), [testsSource]);
  useEffect(() => setGherkinSource(featureSource), [featureSource]);
  useEffect(
    () => () => {
      lastRun.current = -1;
    },
    []
  );

  const show = async (
    language: typeof type,
    inputName: string,
    generate: () => IGeneratedSource | Promise<IGeneratedSource>
  ): Promise<void> => {
    const run = ++lastRun.current;
    setIsBusy(true);
    let content = '';
    let newMessages: string[];
    try {
      const result = await generate();
      content = result.content ?? '';
      newMessages = getMessages(result);
    } catch (error) {
      // The last result is removed, so that nobody takes it for the new one.
      newMessages = [`Error: ${inputName}: ${error instanceof Error ? error.message : String(error)}`];
    }
    if (run === lastRun.current) {
      setType(language);
      setOutput(content);
      setMessages(newMessages);
      setIsBusy(false);
    }
  };

  return (
    <>
      <LineWrapper>
        <SourceCodeEditor updateHandler={setJestSource} value={jestSource} type="typescript" />
        <SourceCodeEditor updateHandler={setGherkinSource} value={gherkinSource} type="markdown" />
      </LineWrapper>

      <LineWrapper>
        <button
          onClick={() => void show('typescript', TESTS_NAME, () => getStepsFromSource(jestSource))}
          type="button"
          disabled={jestSource === ''}
        >
          View DEFINED STEPS
        </button>
        <button
          onClick={() => void show('typescript', TESTS_NAME, () => genCommentsFromSource(jestSource))}
          type="button"
          disabled={jestSource === ''}
        >
          Generate comments of test code from DEFINED STEPS
        </button>
        <button
          onClick={() =>
            void show('typescript', FEATURE_NAME, () =>
              genTestFromSource({ gherkinSource, testsSource: jestSource }, formatInBrowser)
            )
          }
          type="button"
          disabled={gherkinSource === ''}
        >
          Generate test code from Gherkin Document and DEFINED STEPS
        </button>
        <button
          onClick={() => void show('markdown', TESTS_NAME, () => genDocFromSource(jestSource))}
          type="button"
          disabled={jestSource === ''}
        >
          Generate Gherkin from DEFINED STEPS
        </button>
      </LineWrapper>
      {messages.length > 0 && (
        <Messages role="alert">
          {messages.map((message, i) => (
            <li key={i}>{message}</li>
          ))}
        </Messages>
      )}
      <LineWrapper aria-busy={isBusy}>
        <ColumnWrapper>
          <Editor height="40vh" language={type} value={output} onChange={(v) => setOutput(v ?? '')} />
        </ColumnWrapper>
      </LineWrapper>
    </>
  );
};
