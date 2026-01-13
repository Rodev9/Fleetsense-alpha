import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

// Pantallas principales
import LoginScreen from "./src/screens/LoginScreen";
import AdminHomeScreen from "./src/screens/AdminHomeScreen";
import DriverHomeScreen from "./src/screens/DriverHomeScreen";
import AdminUsersScreen from "./src/screens/AdminUsersScreen";
import AdminAlertsScreen from "./src/screens/AdminAlertsScreen";

// Inicializa la base de datos (initDb corre dentro de database.ts)
import "./src/db/database";

const Stack = createNativeStackNavigator();

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="Login"
        screenOptions={{
          headerShown: false,
        }}
      >
        {/* LOGIN */}
        <Stack.Screen
          name="Login"
          component={LoginScreen as React.ComponentType<any>}
        />

        {/* ADMIN */}
        <Stack.Screen
          name="AdminHome"
          component={AdminHomeScreen as React.ComponentType<any>}
        />
        <Stack.Screen
          name="AdminUsers"
          component={AdminUsersScreen as React.ComponentType<any>}
        />
        <Stack.Screen
          name="AdminAlerts"
          component={AdminAlertsScreen as React.ComponentType<any>}
        />

        {/* CHOFER */}
        <Stack.Screen
          name="DriverHome"
          component={DriverHomeScreen as React.ComponentType<any>}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}


