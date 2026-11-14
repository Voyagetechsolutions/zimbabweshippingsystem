import React from 'react';
import { ScrollView } from 'react-native';
import MissedCollections from '../../components/MissedCollections';
import { colors } from '../../theme';
export default function MissedCollectionsScreen() {
  return <ScrollView style={{flex:1,backgroundColor:colors.bg}} contentContainerStyle={{padding:16,paddingBottom:48}} keyboardShouldPersistTaps="handled"><MissedCollections /></ScrollView>;
}
