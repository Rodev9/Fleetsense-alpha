import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import LoginScreen from "../screens/LoginScreen";
import DriverHomeScreen from "../screens/DriverHomeScreen";
import AdminHomeScreen from "../screens/AdminHomeScreen";
import AdminUsersScreen from "../screens/AdminUsersScreen";
import AdminAlertsScreen from "../screens/AdminAlertsScreen"; 

const Stack = createNativeStackNavigator();

export default function AppNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="Login"
        screenOptions={{ headerShown: false }}
      >
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen
          name="DriverHome"
          component={DriverHomeScreen as any}
        />
        <Stack.Screen
          name="AdminHome"
          component={AdminHomeScreen as any}
        />
        <Stack.Screen
          name="AdminUsers"
          component={AdminUsersScreen as any}
        />
        <Stack.Screen
          name="AdminAlerts"
          component={AdminAlertsScreen as any} 
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

