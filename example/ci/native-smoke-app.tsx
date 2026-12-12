import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { getRuntimeInfo, stringHash } from '@preeternal/react-native-file-hash';

export default function App() {
    const [status, setStatus] = useState('FILE_HASH_SMOKE=RUNNING');

    useEffect(() => {
        async function smoke() {
            const info = await getRuntimeInfo();
            if (info.engine !== 'native' && info.engine !== 'zig') {
                throw new Error('Unknown native engine');
            }
            const digest = await stringHash('abc', { algorithm: 'SHA-256' });
            if (
                digest !==
                'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
            ) {
                throw new Error(`Incorrect SHA-256: ${digest}`);
            }
            setStatus('FILE_HASH_SMOKE=PASS');
        }
        smoke().catch((error: unknown) => {
            setStatus(`FILE_HASH_SMOKE=FAIL ${String(error)}`);
        });
    }, []);

    return (
        <View>
            <Text accessible accessibilityLabel={status}>
                {status}
            </Text>
        </View>
    );
}
