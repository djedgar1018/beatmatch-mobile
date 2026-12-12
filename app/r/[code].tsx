// Invite deep link: https://.../r/CODE -> remember the code, then open the feed.
import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Colors } from '../../constants/colors';
import { captureRef } from '../../lib/referral';

export default function InviteLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  useEffect(() => {
    captureRef(code).finally(() => router.replace('/(tabs)/feed' as never));
  }, [code]);
  return <View style={{ flex: 1, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={Colors.primaryLight} /></View>;
}
